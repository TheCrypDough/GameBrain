import {rename} from 'node:fs/promises';
import {join} from 'node:path';
import {inspectMedia} from '../inspect-media.mjs';
import {StudioError} from '../studio-fields.mjs';

// Some MP4 edit lists stop a fraction of a millisecond before the last
// frame ends. Bloodshot switches a partial tail to its compositor. Copy
// the original streams onto a clock divisible by both 24 and 30 instead.
export function clockArgs(input,output){
  return ['-v','error','-nostdin','-n','-protocol_whitelist','file','-format_whitelist','mov',
    '-i',input,'-map','0','-c','copy','-movie_timescale','24000',output];
}

export function clockInstructions(files){
  const fixes=files.filter(file=>file.clock);
  if(!fixes.length)return [];
  return ['## Keep the last frame on the FFmpeg renderer','',
    'These original MP4 files have rounded timing. In a working copy, run the commands below before rendering. Each copies the full streams onto a precise movie clock without encoding. Keep the originals in the ZIP.','',
    ...fixes.map(({path})=>'    ffmpeg '+clockArgs(path,path.replace('.mp4','-precise.mp4')).join(' ')),'',
    'Inside the working copy, put each new file in place of its matching MP4 by removing -precise from its name. Keep the media paths in the JSON unchanged.',''];
}

const sameTime=(a,b)=>a===b||Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=.000501;
function matches(input,output){
  return output&&['type','codec','frameCount','width','height','rotation','channels','sampleRate']
    .every(name=>input[name]===output[name])&&sameTime(input.startSeconds,output.startSeconds)&&
    sameTime(input.durationSeconds,output.durationSeconds);
}

export async function copyClock(dir,path,clock,run){
  try{
    const name='precise.mp4';
    await run(clockArgs(path,name));
    const file=join(dir,name);
    const {streams}=await inspectMedia(file,{formatWhitelist:'mov'});
    const v=streams.find(s=>s.type==='video');
    const [n,d]=(v?.frameRate??'').split('/').map(Number);
    if(v&&n/d===clock.rate&&Math.abs(v.durationSeconds-v.frameCount/clock.rate)<=.00000051&&
      streams.length===clock.streams.length&&clock.streams.every((s,i)=>matches(s,streams[i]))){
      // Only private scratch files are replaced. Library files stay untouched.
      await rename(file,join(dir,path));
      return;
    }
  }catch{}
  throw new StudioError('Could not preserve the last MP4 frame and track timing. Check FFmpeg or move the out point one frame earlier.',409);
}
