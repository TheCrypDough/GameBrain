import {execFile,spawn} from 'node:child_process';
import {once} from 'node:events';
import {stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {promisify} from 'node:util';
import {inspectMedia} from '../inspect-media.mjs';

const run=promisify(execFile);
const cap=128*1024*1024;
export const shotPath=(work,number)=>join(work,'shot-'+number+'.mp4');
async function verify(path,{width,height,frames,probe},final=false){
  const size=(await stat(path)).size;
  if(!size||size>=cap)throw Error('Output size');
  const {streams}=await inspectMedia(path,{executable:probe,formatWhitelist:'mov'});
  const [v,a]=streams;
  if(streams.length!==(final?2:1)||v.type!=='video'||v.codec!=='h264'||v.rotation||
    v.width!==width||v.height!==height||v.frameCount!==frames||v.frameRate!=='24/1'||
    !streams.every(s=>s.startSeconds===0&&Number.isFinite(s.durationSeconds)&&Math.abs(s.durationSeconds-frames/24)<.023))
    throw Error('Check launch clip timing');
  if(final&&(a.type!=='audio'||a.channels!==1||a.codec!=='aac'||a.sampleRate!==48000))throw Error('Check mix');
  return size;
}
export async function renderShot({work,number,executable,stream,timeout,...shape}){
  const path=shotPath(work,number);
  const args=['-v','error','-nostdin','-protocol_whitelist','pipe','-f','image2pipe',
    '-framerate','24','-c:v','mjpeg','-threads','2','-i','pipe:0','-map','0:v:0',
    '-map_metadata','-1','-map_chapters','-1','-an','-sn','-dn','-c:v','libx264',
    '-threads','2','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',
    '-video_track_timescale','24000','-fs',String(cap),'-n',path];
  const job=spawn(executable,args,{windowsHide:true,stdio:['pipe','ignore','ignore'],timeout,killSignal:'SIGKILL'});
  const done=once(job,'close');
  try{
    const [[code]]=await Promise.all([done,pipeline(stream,job.stdin)]);
    if(code!==0)throw Error('Could not render a shot');
  }finally{
    if(job.exitCode===null&&!job.killed)job.kill();
    await done.catch(()=>{});
  }
  await verify(path,shape);
  return {path,filename:'launch-shot-'+number+'.mp4'};
}

// Preserve every compressed picture. The fixed names refer to verified
// Library copies in a new private work folder. The list cannot contain input text.
export async function combine({work,executable,timeout,pcm,...shape}){
  if(pcm.length!==shape.frames*2000)throw Error('Sound length');
  await writeFile(join(work,'list.txt'),'file shot-1.mp4\nfile shot-2.mp4\nfile shot-3.mp4\n',{flag:'wx',mode:0o600});
  await writeFile(join(work,'sound.pcm'),Buffer.from(pcm.buffer,pcm.byteOffset,pcm.byteLength),{flag:'wx',mode:0o600});
  await run(executable,['-v','error','-nostdin','-protocol_whitelist','file','-f','concat','-safe','1','-i','list.txt',
    '-protocol_whitelist','file','-f','s16le','-ar','48000','-ac','1','-i','sound.pcm',
    '-map','0:v:0','-map','1:a:0','-map_metadata','-1','-map_chapters','-1',
    '-c:v','copy','-video_track_timescale','24000','-c:a','aac','-b:a','160k','-movflags','+faststart',
    '-fs',String(cap),'-n','launch.mp4'],{cwd:work,windowsHide:true,timeout,killSignal:'SIGKILL',maxBuffer:65536});
  const path=join(work,'launch.mp4');
  const bytes=await verify(path,shape,true);
  return {path,filename:'launch-clip.mp4',bytes};
}
