import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {pipeline} from 'node:stream/promises';
import {join} from 'node:path';
import {stat,truncate,writeFile} from 'node:fs/promises';
import {inspectMedia} from '../inspect-media.mjs';

const byteLimit=256*1024*1024;

export function reelDimensions({format,quality}){
  const [short,long]=quality==='1080p'?[1080,1920]:[720,1280];
  return format==='portrait'?[short,long]:[long,short];
}

export function outputOptions(path,audioStream,videoStream='0:v:0'){
  return ['-map',videoStream,'-map',audioStream,'-map_metadata','-1','-map_chapters','-1',
    '-c:v','libx264','-threads','2','-preset','veryfast','-crf','17','-pix_fmt','yuv420p',
    '-c:a','aac','-b:a','160k','-movflags','+faststart','-fs',String(byteLimit),'-n',path];
}

export async function encode({work,executable,probe,frames,fps,pcm,stream,timeout,width=1280,height=720,silentDrawing=false,png=silentDrawing}){
  if(!silentDrawing&&pcm.length!==frames*48000/fps)throw Error('Score length');
  const track=join(work,'audio.pcm'),path=join(work,'film.mp4');
  if(silentDrawing){
    // A sparse silent mono track works at every integer drawing rate,
    // including rates where one video frame spans a fractional sample.
    await writeFile(track,'',{mode:0o600,flag:'wx'});
    await truncate(track,Math.round(frames*48000/fps)*2);
  }else await writeFile(track,Buffer.from(pcm.buffer,pcm.byteOffset,pcm.byteLength),{mode:0o600,flag:'wx'});
  const args=['-v','error','-nostdin','-protocol_whitelist','pipe','-f','image2pipe',
    '-framerate',String(fps),'-c:v',png?'png':'mjpeg','-threads','2','-i','pipe:0',
    '-protocol_whitelist','file','-f','s16le','-ar','48000','-ac','1','-i',track,
    ...outputOptions(path,'1:a:0')];
  const job=spawn(executable,args,{windowsHide:true,stdio:['pipe','ignore','ignore'],timeout});
  const done=once(job,'close');
  try{
    const [[exit]]=await Promise.all([done,pipeline(stream,job.stdin)]);
    if(exit!==0)throw Error('Encoding failed');
  }finally{
    if(job.exitCode===null&&!job.killed)job.kill();
    await done.catch(()=>{});
  }
  return encodedMovie({path,probe,frames,fps,width,height});
}

export async function encodedMovie({path,probe,frames,fps,width,height,channels=1}){
  const bytes=(await stat(path)).size;
  const {streams}=await inspectMedia(path,{executable:probe,formatWhitelist:'mov'});
  if(bytes>=byteLimit)throw Error('Check the encoded movie');
  checkPrint(streams,{frames,fps,width,height,channels});
  return {path,bytes};
}

export function checkPrint(streams,{frames,fps,width,height,channels=1}){
  const [video,audio]=streams;
  const span=frames/fps;
  if(streams.length!==2||video.codec!=='h264'||audio.codec!=='aac'||
    video.frameCount!==frames||video.frameRate!==fps+'/1'||video.width!==width||video.height!==height||
    video.rotation||audio.sampleRate!==48000||audio.channels!==channels||
    ![video,audio].every(s=>Number.isFinite(s.durationSeconds)&&Math.abs(s.durationSeconds-span)<.023&&s.startSeconds===0))
    throw Error('Check the encoded movie');
}
