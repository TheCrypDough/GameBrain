import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {regularFile} from '../studio-files.mjs';
import {StudioError} from '../studio-fields.mjs';
import {cueNote} from './observation.mjs';

function check(ok){
  if(!ok)throw new StudioError('The picture or sound check could not be verified. Try a different frame or play the preview.',409);
}
export async function inspectionOutput(file,limit){
  const {handle,info}=await regularFile(file);
  try{
    check(info.size>0&&info.size<=limit);
    const result=await handle.readFile();
    check(result.length===info.size);
    return result;
  }finally{await handle.close()}
}

function stripRange({first,until,mark}){
  const count=Math.min(5,until-first);
  const start=Math.max(first,Math.min(until-count,mark-2));
  return Array.from({length:count},(_,i)=>start+i);
}

function levels(wave,expected){
  check(wave.toString('ascii',0,4)==='RIFF'&&wave.toString('ascii',8,12)==='WAVE');
  let format=false;
  for(let cursor=12;cursor+8<=wave.length;){
    const key=wave.toString('ascii',cursor,cursor+4),size=wave.readUInt32LE(cursor+4);
    const start=cursor+8;
    check(start+size<=wave.length);
    if(key==='fmt '){
      check(size>=16&&wave.readUInt16LE(start)===1&&wave.readUInt16LE(start+2)===2&&
        wave.readUInt32LE(start+4)===48000&&wave.readUInt16LE(start+14)===16);
      format=true;
    }
    if(key==='data'){
      check(format&&size===expected*4);
      const bars=new Array(192).fill(0);
      for(let n=0;n<size;n+=2){
        const i=Math.floor(n*bars.length/size);
        bars[i]=Math.max(bars[i],Math.round(Math.abs(wave.readInt16LE(start+n))/32768*1000));
      }
      return bars;
    }
    cursor=start+size+(size&1);
  }
  check(false);
}

// Allow the CLI's nonzero QA findings only when the expected measurement
// record is present. In particular, arbitrary excerpts have abrupt edges.
export function readSignals(data,range,width,height,sound){
  const {first,frames,fps,mark}=range;
  const picture=data?.picture;
  check(typeof data?.passed==='boolean'&&picture?.frames===frames&&picture.fps===fps&&
    picture.width===width&&picture.height===height&&typeof picture.passed==='boolean');
  if(!sound){
    check(data.audio===null);
    return {};
  }
  const audio=data.audio,cue=data.cues?.[0];
  check(audio?.finite===true&&audio.sample_rate===48000&&audio.frames===Math.round(frames*48000/fps)&&
    Number.isFinite(audio.peak_dbfs)&&audio.peak_dbfs>=-130&&audio.peak_dbfs<=1&&
    Number.isInteger(audio.clipped_samples)&&audio.clipped_samples>=0&&audio.clipped_samples<=2*audio.frames);
  const result={peak:audio.peak_dbfs,clipped:audio.clipped_samples};
  if(!cue||cue.delta_ms===null)return result;
  check(cue.name==='mark'&&Number.isFinite(cue.cue_ms)&&Math.abs(cue.cue_ms-1000*(mark-first)/fps)<.1&&
    Number.isInteger(cue.video_frame)&&cue.video_frame>=0&&cue.video_frame<frames&&
    Number.isFinite(cue.video_ms)&&Math.abs(cue.video_ms-1000*cue.video_frame/fps)<.1&&
    Number.isFinite(cue.audio_ms)&&cue.audio_ms>=0&&cue.audio_ms<1000*frames/fps&&
    Number.isFinite(cue.delta_ms)&&Math.abs(cue.delta_ms-(cue.audio_ms-cue.video_ms))<.1);
  const difference=Math.round(cue.delta_ms);
  const observation=(first+cue.video_frame)+'-'+(difference<0?'m':'p')+Math.abs(difference);
  // Very small changes in a nearly still picture can come from compression.
  if(cue.video_luma_delta>=.01&&cue.audio_onset>0&&cueNote(observation,mark,fps))
    Object.assign(result,{observation,picture:first+cue.video_frame,audioMs:cue.audio_ms});
  return result;
}

export async function inspectMoment({dir,range,project,sound,command,decode}){
  const [width,height]=project.size[0]>project.size[1]?[320,180]:[180,320];
  const {first,frames,fps,mark}=range;
  const tiles=stripRange(range);
  const list=tiles.map(n=>n-first);
  const receipt=await command(['sheet','--in','review.mp4','--frames',list.join(','),'--cols',String(list.length),
    '--tile-w',String(width),'--gap','0','--out','strip.png','--json']);
  check(receipt?.out==='strip.png'&&receipt.rows===1&&receipt.cols===tiles.length&&receipt.tiles===tiles.length&&
    receipt.width===width*tiles.length&&receipt.height===height&&receipt.gap===0&&receipt.label_h===0&&
    receipt.tile_w===width&&receipt.tile_h===height&&list.every((n,i)=>receipt.labels?.[i]?.startsWith('f'+n+' ')));
  const strip=await inspectionOutput(join(dir,'strip.png'),2*1024*1024);
  check(strip.length>=24&&strip.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&
    strip.readUInt32BE(16)===receipt.width&&strip.readUInt32BE(20)===height);

  await mkdir(join(dir,'frames'),{mode:0o700});
  const samples=Math.round(frames*48000/fps);
  const args=['-nostdin','-v','error','-protocol_whitelist','file','-format_whitelist','mov','-threads','2','-i','review.mp4',
    '-map','0:v:0','-an','-vf','scale='+width+':'+height,'-threads','1','-frames:v',String(frames),'frames/frame%04d.png'];
  if(sound)args.push('-map','0:a:0','-vn','-ac','2','-ar','48000','-af','aresample=48000,atrim=end_sample='+samples,
    '-c:a','pcm_s16le','mix.wav');
  await decode(args);
  const qa=['qa','--frames','frames','--fps',String(fps),'--json'];
  if(sound)qa.push('--audio','mix.wav','--cues','mark:'+((mark-first)/fps).toFixed(6));
  const report=await command(qa);
  const signal=readSignals(report,range,width,height,sound);
  let audio;
  if(sound){
    const wave=await inspectionOutput(join(dir,'mix.wav'),256*1024);
    audio={...signal,bars:levels(wave,samples),wave:wave.toString('base64')};
  }
  return {first,frames,fps,mark,width,height,picture:project.size,tiles,strip:strip.toString('base64'),audio};
}
