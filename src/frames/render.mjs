import { execFile } from 'node:child_process';
import { mkdir,mkdtemp,rm,stat,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { inspectMedia } from '../inspect-media.mjs';
import { StudioError } from '../studio-fields.mjs';
import { frameTime } from '../frame-notes/notes.mjs';
import { png,packFrames } from './pixels.mjs';
import { exampleSheet } from './example.mjs';
import { shortFrame } from './short.mjs';
import { courierScore,courierEffects } from './sound.mjs';
import { dimensions } from './spec.mjs';

const execute=promisify(execFile);
const formats={'image/png':'png_pipe','image/jpeg':'jpeg_pipe','video/mp4':'mov','video/webm':'matroska,webm'};
const cap=256*1024*1024;
const fail=message=>{throw new StudioError(message,409)};
async function stage(dir,files,file){
  const path=join(dir,'donor.media');
  const fmt=formats[file.preview];
  if(!fmt)fail('Choose a supported recording or still.');
  await files.stageBrowserAsset(file,path);
  const info=await inspectMedia(path,{formatWhitelist:fmt});
  const v=info.streams.find(s=>s.type==='video');
  if(!v||file.kind==='image'&&!['png','mjpeg'].includes(v.codec))fail('Choose a flat sheet or a video with a picture track.');
  const rotation=v.rotation??0;
  if(rotation%90!==0)fail('For a tilted recording, export an upright copy first.');
  // Match the image the browser displays, including the orientation of phone video.
  const swap=rotation%180!==0;
  const media=dimensions({kind:file.kind,width:swap?v.height:v.width,height:swap?v.width:v.height,
    seconds:v.durationSeconds??info.durationSeconds});
  return {media,duration:info.durationSeconds,args:['-nostdin','-v','error','-protocol_whitelist','file','-format_whitelist',fmt,
    '-threads','2','-i',path]};
}
const crop=({x,y,w,h})=>`crop=w=${w}:h=${h}:x=${x}:y=${y}:exact=1`;

async function panels(dir,run,input,sheet,check){
  const {parts,plan:{fps}}=sheet;
  // Decode once and retain only selected tracks. There is no way to recover
  // isolated location sound from a mix shared across all panels.
  const labels=parts.map((_,i)=>'[source'+i+']');
  const steps=[`[0:v:0]setpts=PTS-STARTPTS,fps=${fps}:start_time=0,trim=end_frame=${Math.max(...parts.map(p=>p.to))},split=${parts.length}${labels.join('')}`];
  const args=[],files=[];
  for(const [i,c] of parts.entries()){
    const filename=`panel-${c.cell}.mp4`,path=join(dir,filename);
    files.push({path,filename});
    steps.push(`${labels[i]}trim=start_frame=${c.from}:end_frame=${c.to},setpts=PTS-STARTPTS,${crop(c.rect)},setsar=1,format=yuv420p[out${i}]`);
    args.push('-map',`[out${i}]`,'-map_metadata','-1','-map_chapters','-1','-an','-sn','-dn','-c:v','libx264','-threads','1','-preset','veryfast',
      '-crf','17','-fps_mode','passthrough','-movflags','+faststart','-fs',String(cap),path);
  }
  await run([...input,'-filter_complex_threads','1','-filter_complex',steps.join(';'),...args]);
  check();
  let bytes=0;
  for(const [i,{path}] of files.entries()){
    const {streams}=await inspectMedia(path,{formatWhitelist:'mov'});
    const [v]=streams,{rect,frames}=parts[i];
    if(streams.length!==1||v.rotation||v.codec!=='h264'||v.frameRate!==fps+'/1'||v.width!==rect.w||v.height!==rect.h||
      v.frameCount!==frames||Math.abs(v.durationSeconds*fps-frames)>.1)
      fail('One panel does not match the selected boundaries. Check duration and crop size.');
    bytes+=(await stat(path)).size;
    if(bytes>cap)fail('Use shorter panel cuts. Together they must fit in 256 MiB.');
  }
  return {files,report:{bytes,clock:fps,panels:files.length}};
}

async function atlas(run,input,sheet){
  const {plan,media,parts,atlas}=sheet;
  const sample=plan.mode==='flipbook';
  const frames=sample?parts.length:1;
  const count=4*(sample?atlas.width*atlas.height:media.width*media.height);
  const filter=sample?['setpts=PTS-STARTPTS','fps='+plan.fps+':start_time=0',
    `trim=start_frame=${plan.first}:end_frame=${parts.at(-1).frame+1}`,
    `select='not(mod(n,${plan.stride}))'`,crop(parts[0].rect),
    `scale=${atlas.cellWidth}:${atlas.cellHeight}:flags=lanczos`,'format=rgba'].join(','):'format=rgba';
  const {stdout}=await run([...input,'-map','0:v:0','-an','-threads','1','-filter_threads','1','-vf',filter,
    '-fps_mode','passthrough','-frames:v',String(frames),'-pix_fmt','rgba','-f','rawvideo','-'],count+1024);
  const {pixels,report}=packFrames(sheet,stdout);
  return {files:[{filename:'sprites.png',bytes:png(atlas,pixels)}],report};
}

export function createSheetWorker({libraryFiles,scratchRoot,encode,executable=process.env.GAMEBRAIN_FFMPEG??'ffmpeg'}){
  if(!libraryFiles||!scratchRoot)return;
  let busy=false;
  async function work(file,check,run){
    if(!encode)fail('Enable local FFmpeg on this Studio host.');
    if(busy)fail('The frame worker is busy. Try again when the current job finishes.');
    let dir;
    busy=true;
    try{
      check();
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      dir=await mkdtemp(join(scratchRoot,'frames-'));
      const {media,duration,args}=await stage(dir,libraryFiles,file);
      check();
      return await run(dir,media,args,duration);
    }catch(e){
      if(e instanceof StudioError)throw e;
      fail('Check the original format, size and local FFmpeg installation. No incomplete file was saved.');
    }finally{
      try{if(dir)await rm(dir,{recursive:true,force:true,maxRetries:3})}finally{busy=false}
    }
  }
  return {
    canRender:!!encode,
    async still({file,clock,frame,check}){
      return work(file,check,async(dir,media,args,duration)=>{
        const times=[media.seconds,duration].filter(Number.isFinite);
        if(media.kind!=='video'||media.width!==clock.width||media.height!==clock.height||
           clock.duration>3600||!times.some(t=>Math.abs(t-clock.duration)<=.5/clock.fps))
          fail('The video and the review clock differ. Reopen the original before choosing a cover.');
        const factor=Math.min(1,1280/Math.max(media.width,media.height),Math.sqrt(921600/(media.width*media.height)));
        const width=Math.max(1,Math.floor(media.width*factor)),height=Math.max(1,Math.floor(media.height*factor));
        // Start from a preceding keyframe, preserving timestamps relative to the
        // container. A microphone may start before a phone's first picture.
        const at=frameTime(clock,frame),seek=Math.max(0,Math.floor(at)-1);
        const input=seek?['-ss',String(seek),'-noaccurate_seek',...args]:args;
        const time=Math.round((at-seek)*1e6);
        // The picture visible at t can start much earlier than t. Make t the
        // origin and round future timestamps up, keeping the last visible frame.
        const filter=`settb=AVTB,setpts=PTS-${time},fps=1:start_time=0:round=up:eof_action=pass,`+
          `scale=${width}:${height}:flags=lanczos,format=rgba`;
        const {stdout}=await execute(executable,[...input,'-map','0:v:0','-an','-threads','1','-filter_threads','1',
          '-vf',filter,'-fps_mode','passthrough','-frames:v','1','-f','rawvideo','-'],
          {cwd:dir,windowsHide:true,encoding:'buffer',timeout:60000,killSignal:'SIGKILL',maxBuffer:width*height*4+1024});
        check();
        if(stdout.length!==width*height*4)fail('No picture at this time. Try a different frame.');
        return png({width,height},stdout);
      });
    },
    async sample(sheets,projectId,check){
      const sample=exampleSheet();
      const [file]=await libraryFiles.retainGeneratedSet([{filename:'wick.png',bytes:png(sample,sample.pixels)}],
        ([staged])=>{check();return [sheets.sample(projectId,staged)]});
      return file.versionId;
    },
    async movie(sheets,projectId,check,kind='wick'){
      if(!encode)fail('Enable FFmpeg to make the example recording.');
      if(busy)fail('A sheet is already processing. Try again shortly.');
      let dir;
      busy=true;
      try{
        check();
        const cape=kind==='cape';
        const cached=cape?sheets.capeMovie(projectId):sheets.exampleMovie(projectId);
        if(cached){
          for(const file of cached){await libraryFiles.verify(file);check()}
          return cached[0].id;
        }
        await mkdir(scratchRoot,{recursive:true,mode:0o700});
        dir=await mkdtemp(join(scratchRoot,cape?'dawn-':'wick-'));
        const plate=cape?await import('./cape.mjs'):null;
        const cloth=plate?.capeFrames();
        const count=cape?plate.capePlate.frames:72;
        for(let i=0;i<count;i++){
          check();
          const frame=cape?png(plate.capePlate,Buffer.from(cloth.next().value.buffer)):shortFrame(i);
          await writeFile(join(dir,i+'.png'),frame,{flag:'wx',mode:0o600});
        }
        const filename=cape?sheets.capeName(projectId):'wick.mp4';
        const path=join(dir,filename);
        check();
        await execute(executable,['-nostdin','-v','error','-protocol_whitelist','file','-threads','2','-framerate','24',
          '-i','%d.png','-c:v','libx264','-threads','2','-pix_fmt','yuv420p','-movflags','+faststart','-crf','15',...cape?['-movie_timescale','24000']:[],path],
          {cwd:dir,timeout:45000,windowsHide:true,killSignal:'SIGKILL'});
        const {streams}=await inspectMedia(path,{formatWhitelist:'mov'});
        if(streams.length!==1||streams[0].frameCount!==count||streams[0].frameRate!=='24/1'||
          cape&&(streams[0].width!==plate.capePlate.width||streams[0].height!==plate.capePlate.height))fail('The example recording was incomplete.');
        const files=[{path,filename}];
        if(!cape)for(const [filename,sound] of [['mail-by-moonlight.wav',courierScore],['wind-and-chimes.wav',courierEffects]]){
          check();
          const target=join(dir,filename);
          await writeFile(target,sound(),{flag:'wx',mode:0o600});
          files.push({path:target,filename});
        }
        const [file]=await libraryFiles.retainGeneratedFiles(files,snapshots=>{
          check();
          return cape?sheets.saveCape(projectId,snapshots[0]):sheets.movie(projectId,snapshots);
        });
        return file.versionId;
      }catch(e){
        if(e instanceof StudioError)throw e;
        fail('Check local FFmpeg before making the example film.');
      }finally{
        try{if(dir)await rm(dir,{recursive:true,force:true,maxRetries:3})}finally{busy=false}
      }
    },
    async inspect(sheets,projectId,source,check){
      const file=sheets.pins(projectId).find(f=>f.id===source);
      if(!file)fail('Pin this source before reading its dimensions.');
      return work(file,check,(_dir,media)=>media);
    },
    async build({sheets,projectId,id,stamp,check}){
      const saved=sheets.ready(projectId,id,stamp);
      if(saved.outputs.length){
        for(const file of [saved.file,...saved.outputs])await libraryFiles.verify(file);
        check();
        return sheets.finish(projectId,id,stamp);
      }
      return work(saved.file,check,async(dir,media,args)=>{
        const expected=saved.sheet.media;
        if(expected.width!==media.width||expected.height!==media.height||expected.kind!==media.kind||
            media.kind==='video'&&Math.abs(media.seconds-expected.seconds)>.05)
          fail('This layout does not match the source. Inspect the original and save a new version.');
        const run=(command,limit=96*1024)=>execute(executable,command,{cwd:dir,windowsHide:true,
          encoding:'buffer',timeout:8*60_000,maxBuffer:limit,killSignal:'SIGKILL'});
        const movie=saved.mode==='panels';
        const {files,report}=movie?await panels(dir,run,args,saved.sheet,check):await atlas(run,args,saved.sheet);
        check();
        const save=staged=>{
          check();
          return sheets.finish(projectId,id,stamp,staged,report);
        };
        return movie?libraryFiles.retainGeneratedFiles(files,save):libraryFiles.retainGeneratedSet(files,save);
      });
    }
  };
}
