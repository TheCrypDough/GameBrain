import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {inspectMedia} from '../inspect-media.mjs';
import {StudioError} from '../studio-fields.mjs';
import {copyMovie} from '../film-print/opening.mjs';
import {encodedMovie,outputOptions} from '../film-print/encode.mjs';

const fps=24,rate=48000,samples=rate/fps;
const sourceError=()=>new StudioError('Check the selected footage and start frame. Each clip must cover the whole shot.',409);

// Read only the verified project version. A repeated camera take can supply
// different ranges without copying it into the scratch folder twice.
async function input(clip,{work,libraryFiles,check,probe},index){
  if(!['mov','matroska'].includes(clip.container))throw sourceError();
  const allowed=clip.container==='mov'?'mov':'matroska,webm';
  const path=join(work,'input-'+index+'.media');
  await copyMovie(libraryFiles,clip,path,check);
  check();
  const report=await inspectMedia(path,{executable:probe,formatWhitelist:allowed});
  const tracks=clipTracks(report);
  const args=['-protocol_whitelist','file','-format_whitelist',allowed,'-f',clip.container,'-threads','2','-i',path];
  return {args,...tracks};
}

function clipTracks(report){
  const video=report.streams.find(s=>s.type==='video');
  const audio=report.streams.find(s=>s.type==='audio');
  if(!video||!(video.width>0&&video.height>0)||video.width*video.height>3840*2160*4)throw sourceError();
  return {video,audio,duration:video.durationSeconds??report.durationSeconds};
}

export function checkClip(clip,report,count){
  const file=clipTracks(report);
  range(clip,file,count);
  sound(0,clip,file,count,'a0');
}

// Normalize to the board clock before choosing pictures. Cut the same
// window of sound, preserving a recording's audio lead or delayed start.
function range(clip,file,count){
  const end=clip.from+count;
  if(!Number.isSafeInteger(clip.from)||clip.from<0||clip.from>999999||typeof clip.sound!=='boolean'||
    !(file.duration>0)||file.duration*fps+.01<end)throw sourceError();
  if(clip.sound&&!file.audio)
    throw new StudioError('This recording has no audio. Turn off clip sound or choose another recording.',409);
  return `setpts=PTS-STARTPTS,fps=${fps}:start_time=0,trim=start_frame=${clip.from}:end_frame=${end},`;
}

function sound(i,clip,file,count,output){
  const length=count*samples;
  if(!clip?.sound)return `anullsrc=r=${rate}:cl=mono,atrim=end_sample=${length},`+
    `aformat=sample_fmts=fltp:channel_layouts=mono,asetpts=N/SR/TB[${output}]`;
  const offset=Math.round(((file.audio.startSeconds??file.video.startSeconds??0)-(file.video.startSeconds??0))*rate);
  const from=clip.from*samples-offset;
  if(!Number.isSafeInteger(from)||from+length<=0||
    file.audio.durationSeconds!=null&&from>=file.audio.durationSeconds*rate)
    throw new StudioError('This range has no recorded sound. Turn off clip sound or change the start frame.',409);
  const silence=from<0?`adelay=${-from}S:all=1,`:'';
  return `[${i}:a:0]aresample=${rate},aformat=sample_fmts=fltp:channel_layouts=mono,`+
    `atrim=start_sample=${Math.max(0,from)}:end_sample=${from+length},asetpts=N/SR/TB,${silence}`+
    `apad=whole_len=${length},atrim=end_sample=${length},asetpts=N/SR/TB[${output}]`;
}

// Place the selected file's first sample at the requested local frame.
// Normalize both tracks to the same clock, then stop at the next cut.
async function effects(shots,options,args,graph){
  const {work,check,probe,libraryFiles}=options;
  const inputs=new Map();
  let next=shots.length;
  for(const [i,{effect,clip,start,end}] of shots.entries()){
    if(!effect)continue;
    check();
    const {id,at,level,container}=effect;
    if(!['wav','mp3'].includes(container)||!(effect.size>0&&effect.size<=32*1024*1024)||
      !Number.isInteger(at)||at<0||at>=end-start||!Number.isInteger(level)||level<1||level>100)
      throw new StudioError('Check the sound, starting frame and level in shot '+(i+1)+'.');
    let path=inputs.get(id);
    if(!path){
      path=join(work,'cue-'+i+'.media');
      await copyMovie(libraryFiles,effect,path,check);
      const meta=await inspectMedia(path,{executable:probe,formatWhitelist:container});
      if(meta.container!==container||!meta.streams.some(s=>s.type==='audio'&&s.sampleRate>0))
        throw new StudioError('Check the pinned sound file in shot '+(i+1)+'.',409);
      inputs.set(id,path);
    }
    const length=(end-start)*samples,delay=at*samples;
    args.push('-protocol_whitelist','file','-format_whitelist',container,'-f',container,'-threads','1','-t',
      String((length-delay)/rate),'-i',path);
    graph.push(`[${next++}:a:0]aresample=${rate},aformat=sample_fmts=fltp:channel_layouts=mono,`+
      `atrim=end_sample=${length-delay},asetpts=N/SR/TB,volume=${level/100},adelay=${delay}S:all=1,`+
      `apad=whole_len=${length},atrim=end_sample=${length},asetpts=N/SR/TB[cue${i}]`);
    // Half of each when both are enabled. The other track is an exact
    // silent window when there is no production sound to mix.
    graph.push(`[bed${i}][cue${i}]amix=inputs=2:duration=first:normalize=${clip?.sound?1:0},asetpts=N/SR/TB[a${i}]`);
  }
}

async function run(executable,args,timeout,progress,check){
  const child=spawn(executable,args,{windowsHide:true,timeout,stdio:['ignore','pipe','ignore']});
  const done=once(child,'close');
  let failure;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data',chunk=>{
    if(failure)return;
    try{
      check();
      const match=chunk.match(/^frame=(\d+)$/mu);
      if(match)progress.done=Math.min(progress.total,Number(match[1]));
    }catch(error){failure=error;child.kill()}
  });
  const [exit]=await done;
  if(failure)throw failure;
  if(exit!==0)throw sourceError();
}

export async function encodeClips(options){
  const {shots,pictures,work,width,height,check,frames,executable,probe,timeout,progress}=options;
  const args=['-v','error','-nostdin','-progress','pipe:1','-nostats','-filter_complex_threads','1'];
  const graph=[],files=new Map();
  for(const [i,{start,end,clip}] of shots.entries()){
    check();
    const count=end-start;
    let file,trim;
    if(clip){
      if(!files.has(clip.id))files.set(clip.id,await input(clip,options,i));
      file=files.get(clip.id);
      trim=range(clip,file,count);
      args.push(...file.args);
    }else{
      const path=join(work,'frame-'+i+'.jpg'),jpeg=pictures[i];
      if(!jpeg?.length||jpeg.length>4096000)throw sourceError();
      await writeFile(path,jpeg,{mode:0o600,flag:'wx'});
      args.push('-protocol_whitelist','file','-f','image2','-pattern_type','none','-loop','1',
        '-framerate',String(fps),'-threads','1','-i',path);
      trim='trim=end_frame='+count+',';
    }
    const fit=`scale=w='max(2,min(${width},trunc(${height}*dar/2)*2))':h='max(2,min(${height},trunc(${width}/dar/2)*2))'`;
    graph.push(`[${i}:v:0]${trim}settb=1/${fps},setpts=N,${fit},setsar=1,`+
      `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p[v${i}]`);
    graph.push(sound(i,clip,file,count,(shots[i].effect?'bed':'a')+i));
  }
  await effects(shots,options,args,graph);
  // Separate concatenation prevents audio padding from creating an extra
  // picture at a cut. The verifier insists on the precise frame count.
  const sequence=type=>shots.map((_,i)=>'['+type+i+']').join('')+'concat=n='+shots.length;
  graph.push(sequence('v')+':v=1:a=0,settb=1/24,setpts=N[outv]',
    sequence('a')+':v=0:a=1,asetpts=N/SR/TB[outa]');
  const path=join(work,'film.mp4');
  args.push('-filter_complex',graph.join(';\n'),'-fps_mode','passthrough',
    ...outputOptions(path,'[outa]','[outv]'));
  check();
  await run(executable,args,timeout,progress,check);
  check();
  const result=await encodedMovie({path,probe,frames,fps,width,height});
  progress.done=frames;
  return result;
}
