import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { mkdir,mkdtemp,rm,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { regularFile } from '../studio-files.mjs';
import { inspectMedia } from '../inspect-media.mjs';
import { maxLibraryFileBytes } from '../library-files.mjs';
import { StudioError } from '../studio-fields.mjs';
import { inspectShots } from '../shot-review/scan.mjs';
import {previewRange} from './pauses.mjs';
import {labelWindows,position,presenterBox,screens as sizes} from './labels.mjs';
import {channelWindow} from './channels.mjs';
import { rates,speechWords } from './timeline.mjs';

const run=promisify(execFile);
const containers={'video/mp4':'mov','video/webm':'matroska,webm','audio/mpeg':'mp3','audio/wav':'wav'};
function checkRange(stream,end,fps,role,duration){
  const time=stream?.durationSeconds??duration;
  if(!stream||!(time>0)||time*fps+.01<end)
    throw new StudioError(`Check the duration of the ${role} recording. The edit needs ${end} frames at ${fps} fps.`);
}
function expression(clips,active=()=>true,clock='n'){
  const ranges=[];
  for(const c of clips)if(active(c)){
    if(ranges.at(-1)?.end===c.start)ranges.at(-1).end=c.end;
    else ranges.push({start:c.start,end:c.end});
  }
  return ranges.map(c=>`between(${clock},${c.start},${c.end-1})`).join('+')||'0';
}

// Normalize both pictures and audio to one clock. At the supported rates,
// every video exposure spans a whole number of 48 kHz samples.
function graph(edit,sources,plates) {
  const {plan:p,clips}=edit,{fps,format,to}=p;
  const [w,h]=sizes[format],g=[];
  const input=(key,track)=>`[${sources[key].index}:${track}:0]`;
  const normalize=`setpts=PTS-STARTPTS,fps=${fps}:start_time=0,scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p`;
  const withScreen=clips.some(c=>c.source!=='main'),inset=clips.some(c=>c.source==='pip');
  const keep=expression(clips);
  g.push(input('main','v')+normalize+`,trim=end_frame=${to}`+(inset?',split=2[base][small]':'[base]'));
  if(withScreen){
    // Some FFmpeg builds start counting overlay frames only when the delayed
    // secondary track arrives. Match both layers on the primary PTS instead.
    const clock=`round(t*${fps})`;
    const use=expression(clips,c=>c.source!=='main',clock);
    g.push(input('screen','v')+normalize+`,trim=start_frame=${Math.max(0,p.screenOffset)}:end_frame=${to+p.screenOffset},setpts=PTS-STARTPTS+${Math.max(0,-p.screenOffset)}[alt]`);
    g.push(`[base][alt]overlay=eof_action=pass:repeatlast=0:enable='${use}'[full]`);
    if(inset){
      const box=presenterBox(format);
      g.push(`[small]scale=${box.width}:${box.height}[corner]`);
      g.push(`[full][corner]overlay=x=${box.x}:y=${box.y}:enable='${expression(clips,c=>c.source==='pip',clock)}'[pip]`);
    }
  }
  const picture=inset?'pip':withScreen?'full':'base';
  const out=plates.length?'edit0':'outv';
  g.push(`[${picture}]select='${keep}',setpts=N/(${fps}*TB),format=yuv420p[${out}]`);
  // Place each PNG after the cut on the retained clock. Only generated
  // coordinates and frame numbers enter the FFmpeg expression.
  const tick=`round(t*${fps})`;
  for(const [i,{run,plate,index}] of plates.entries()){
    const {start,end,travel}=run;
    const fixed=position(run,start+travel,format,plate);
    let x=String(fixed.x);
    for(let at=start+travel-1;at>=start;at--){
      const left=position(run,at,format,plate).x;
      x=`if(eq(${tick},${at}),${left},${x})`;
    }
    const next=i+1===plates.length?'outv':'edit'+(i+1);
    g.push(`[edit${i}][${index}:v:0]overlay=x='${x}':y=${fixed.y}:repeatlast=1:enable='between(${tick},${start},${end-1})'[${next}]`);
  }
  g.push(soundGraph(p,clips,sources));
  return g.join(';\n');
}

// The saved movie and the private listening window share the same 48 kHz
// clock, channel layout, gain, track offsets and music bed.
function soundGraph(p,clips,sources){
  const {fps,to}=p,g=[],keep=expression(clips);
  const input=(key,track)=>`[${sources[key].index}:${track}:0]`;
  const count=48000/fps,samples=to*count;
  function sound(key,offset,gain,extra,target){
    const delay=-offset*count;
    const source=sources[key].audio?input(key,'a')+'aresample=48000:first_pts=0':'anullsrc=r=48000:cl=stereo';
    const sync=delay>0?`adelay=${delay}S:all=1,`:delay<0?`atrim=start_sample=${-delay},`:'';
    // Copy one input to both channels before adding music or ambience.
    const side=p.micChannel==='left'?0:1;
    const route=target==='voice'&&p.micChannel?`pan=stereo|c0=c${side}|c1=c${side},`:'';
    g.push(source+',aformat=sample_fmts=fltp:channel_layouts=stereo,'+route+sync+
      `apad=whole_len=${samples},atrim=end_sample=${samples},asetpts=N/SR/TB,volume=${gain/100},asetnsamples=n=${count}:p=1${extra}[${target}]`);
  }
  sound(p.mic?'mic':'main',p.micOffset,p.micGain,`,volume=0:enable='${expression(clips,c=>c.muted)}'`,'voice');
  if(p.bed){
    sound('bed',p.bedOffset,p.bedGain,'','bed');
    g.push(`[voice][bed]amix=inputs=2:duration=first:normalize=0,asetnsamples=n=${count}:p=1[mix]`);
  }
  g.push(`[${p.bed?'mix':'voice'}]aselect='${keep}',asetpts=N/SR/TB[outa]`);
  return g.join(';\n');
}

async function inputs(directory,files,saved,check,checkChannels=false){
  const {edit:{plan:p,clips}}=saved;
  const args=[],sources={};
  for(const [key,file] of Object.entries(saved.sources)){
    check();
    const audio=key==='mic'||key==='bed';
    const path=join(directory,key+'.media');
    if(audio)await files.stageAudio(file,path);
    else await files.stageVideo(file,path);
    const allowed=containers[file.preview];
    const report=await inspectMedia(path,{formatWhitelist:allowed});
    const v=report.streams.find(s=>s.type==='video'),a=report.streams.find(s=>s.type==='audio');
    if(audio&&!a||!audio&&(!v||v.width*v.height>3840*2160*4))
      throw new StudioError('Choose a supported '+key+' recording.');
    if(key===(p.mic?'mic':'main')&&(p.micChannel||checkChannels)){
      if(!a)throw new StudioError('Choose a recording or microphone with sound.',409);
      if(a.channels===1)throw new StudioError('This input is mono. Keep the original to hear it on both sides.',409);
      if(a.channels!==2)throw new StudioError('Use a two-channel recording to choose a side.',409);
    }
    if(key==='main')checkRange(v,p.to,p.fps,'primary',report.durationSeconds);
    if(key==='screen'){
      const last=clips.findLast(c=>c.source!=='main');
      if(last)checkRange(v,last.end+p.screenOffset,p.fps,'screen',report.durationSeconds);
    }
    if(key==='mic'){
      const last=clips.findLast(c=>!c.muted);
      if(last)checkRange(a,last.end+p.micOffset,p.fps,'microphone',report.durationSeconds);
    }
    sources[key]={index:Object.keys(sources).length,audio:!!a,seconds:report.durationSeconds};
    args.push('-protocol_whitelist','file','-format_whitelist',allowed,'-threads','2','-i',path);
  }
  return {sources,args};
}
export function createRecordingEditor({scratchRoot,libraryFiles,encode,speech,labelPrinter,executable=process.env.GAMEBRAIN_FFMPEG??'ffmpeg'}){
  if(!encode||!libraryFiles||!scratchRoot)return;
  let busy=false;
  async function render({edits,projectId,id,stamp,check}) {
    if(busy)throw new StudioError('An edit is already rendering. Try again shortly.',409);
    const saved=edits.ready(projectId,id,stamp);
    const {edit}=saved,{fps,format}=edit.plan;
    busy=true;
    let dir;
    try{
      if(saved.output){
        for(const file of [...Object.values(saved.sources),saved.output])await libraryFiles.verify(file);
        check();
        return edits.pin(projectId,id,stamp);
      }
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      dir=await mkdtemp(join(scratchRoot,'edit-'));
      const {sources,args}=await inputs(dir,libraryFiles,saved,check);
      const output=join(dir,'edit.mp4'),script=join(dir,'timeline.txt');
      const plates=[],runs=labelWindows(edit).filter(run=>run.first!==null);
      if(runs.length){
        if(!labelPrinter)throw new StudioError('Enable the local film browser to render on-screen labels.',409);
        const images=await labelPrinter({key:id,items:runs.map(run=>run.item),format,check});
        for(const [i,run] of runs.entries()){
          const path=join(dir,'label-'+i+'.png'),plate=images[i];
          await writeFile(path,plate.bytes,{flag:'wx',mode:0o600});
          args.push('-protocol_whitelist','file','-threads','1','-f','png_pipe','-i',path);
          plates.push({run,plate,index:Object.keys(sources).length+i});
        }
      }
      await writeFile(script,graph(edit,sources,plates),{flag:'wx',mode:0o600});
      check();
      await run(executable,['-nostdin','-v','error','-filter_complex_threads','1',...args,
        '-filter_complex_script',script,'-map','[outv]','-map','[outa]','-map_metadata','-1','-map_chapters','-1',
        '-c:v','libx264','-threads','2','-crf','17','-preset','veryfast','-fps_mode','passthrough','-c:a','aac',
        '-ar','48000','-ac','2','-b:a','192k','-movflags','+faststart','-fs',String(maxLibraryFileBytes),output],
        {cwd:dir,windowsHide:true,timeout:20*60_000,killSignal:'SIGKILL',maxBuffer:64*1024});
      const report=await inspectMedia(output,{formatWhitelist:'mov'});
      const [v,a]=report.streams,[w,h]=sizes[format];
      if(report.streams.length!==2||v?.codec!=='h264'||v.frameCount!==edit.length||v.frameRate!==fps+'/1'||
        v.width!==w||v.height!==h||a?.codec!=='aac'||a.sampleRate!==48000||a.channels!==2||
        Math.abs((a.durationSeconds??0)-edit.length/fps)>.03)
        throw new StudioError('The result did not match the selected picture and sound timing. Try a shorter section.',409);
      const {handle,info}=await regularFile(output);
      try{
        const tracks=Object.fromEntries(Object.entries(sources).map(([k,s])=>[k,{audio:s.audio,seconds:s.seconds}]));
        const receipt={fps,frames:v.frameCount,width:w,height:h,tracks,...(plates.length&&{labels:plates.length})};
        return await libraryFiles.retainRender(handle,info,{id,type:'video/mp4'},file=>{
          check();
          return edits.pin(projectId,id,stamp,file,receipt);
        },'recording-edit.mp4');
      }finally{await handle.close()}
    }catch(e){
      if(e instanceof StudioError)throw e;
      throw new StudioError('Check the original files and the local FFmpeg installation. The edit is still saved.',409);
    }finally{
      try{if(dir)await rm(dir,{recursive:true,force:true,maxRetries:3})}finally{busy=false}
    }
  }
  async function transcribe({edits,projectId,source,fps,offset,check}){
    if(busy)throw new StudioError('A local edit is in progress. Try again shortly.',409);
    if(!rates.includes(fps)||!Number.isSafeInteger(offset)||Math.abs(offset)>fps*3600)throw new StudioError('Check the timing.');
    const file=edits.pins(projectId).find(f=>f.id===source);
    if(!file)throw new StudioError('Pin this recording before transcribing it.',409);
    let dir;
    busy=true;
    try{
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      dir=await mkdtemp(join(scratchRoot,'words-'));
      const input=join(dir,'source.media'),output=join(dir,'speech.pcm');
      if(file.kind==='audio')await libraryFiles.stageAudio(file,input);
      else await libraryFiles.stageVideo(file,input);
      const allowed=containers[file.preview];
      const info=await inspectMedia(input,{formatWhitelist:allowed});
      if(!info.streams.some(s=>s.type==='audio')||!(info.durationSeconds>0&&info.durationSeconds<=3600))
        throw new StudioError('Choose a recording with sound up to one hour long.');
      check();
      const model=await speech.inspect();
      await run(executable,['-nostdin','-v','error','-protocol_whitelist','file','-format_whitelist',allowed,'-threads','2','-i',input,
        '-map','0:a:0','-vn','-t','3600','-af','aresample=16000:first_pts=0','-ar','16000','-ac','1','-f','s16le',output],
        {cwd:dir,windowsHide:true,timeout:120000,killSignal:'SIGKILL'});
      check();
      const data=await speech.recognize(output,model.digest);
      check();
      if(!edits.pins(projectId).some(f=>f.id===source&&f.sha256===file.sha256))
        throw new StudioError('Reopen the selected recording.',409);
      return speechWords(data,fps,offset);
    }catch(e){
      if(e instanceof StudioError)throw e;
      throw new StudioError('No timed words available. Check the recording and local Whisper setup or add caption times.',409);
    }finally{
      try{if(dir)await rm(dir,{recursive:true,force:true,maxRetries:3})}finally{busy=false}
    }
  }
  async function listen({edits,projectId,id,stamp,at,check},inputOnly=false){
    if(busy)throw new StudioError('A local edit is in progress. Try again shortly.',409);
    check();
    const saved=edits.ready(projectId,id,stamp),{plan}=saved.edit;
    let window;
    try{window=inputOnly?channelWindow(saved.edit,at):previewRange(saved.edit,at);}
    catch{throw new StudioError(inputOnly?'Move to a kept frame with speech enabled.':'Select a pause in this saved edit.');}
    const {from,to}=window;
    let dir;
    busy=true;
    try{
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      dir=await mkdtemp(join(scratchRoot,'listen-'));
      const voice=plan.mic?'mic':'main';
      // Both windows stop at a cut or mute. The channel check taps just the
      // selected source before gain, side selection and music. Keep its offset.
      const clips=[{start:from,end:to}];
      const mix=inputOnly?{...plan,to,bed:null,micChannel:'',micGain:100}:{...plan,to};
      const selected=inputOnly?{sources:{[voice]:saved.sources[voice]},edit:{plan:mix,clips}}:saved;
      const {sources,args}=await inputs(dir,libraryFiles,selected,check,inputOnly);
      if(!sources[voice].audio)throw new StudioError('Choose a recording or microphone with sound.',409);
      const graph=soundGraph(mix,clips,sources);
      const size=(to-from)*(48000/plan.fps)*4;
      check();
      const {stdout}=await run(executable,['-nostdin','-v','error','-filter_complex_threads','1',...args,
        '-filter_complex',graph,'-map','[outa]','-ar','48000','-ac','2','-f','s16le','pipe:1'],
        {cwd:dir,windowsHide:true,encoding:'buffer',maxBuffer:size+1024,timeout:60000,killSignal:'SIGKILL'});
      if(stdout.length!==size)throw new StudioError('The selected audio did not match the preview window.',409);
      check();
      edits.ready(projectId,id,stamp);
      return stdout;
    }catch(e){
      if(e instanceof StudioError)throw e;
      throw new StudioError('Could not play this section. Check the recordings and local FFmpeg.',409);
    }finally{
      try{if(dir)await rm(dir,{recursive:true,force:true,maxRetries:3})}finally{busy=false}
    }
  }
  async function shots(job){
    if(busy)throw new StudioError('A local edit is in progress. Try again shortly.',409);
    busy=true;
    try{return await inspectShots({...job,scratchRoot,libraryFiles,executable})}
    finally{busy=false}
  }
  return {render,shots,listen,canLabel:!!labelPrinter,channels:job=>listen(job,true),transcribe:speech?transcribe:null};
}
