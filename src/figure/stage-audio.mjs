import {recordings,readCues} from './stage-cues.mjs';
import {execFile} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {promisify} from 'node:util';
import {StudioError} from '../studio-fields.mjs';
import {analyze,perFrame,sourceFrames,readVoices,sampleRate,voiceMix} from './stage-voice.mjs';

const run=promisify(execFile);
let jobs=0;
export async function loadVoice(shots,p,files,id){
  const take=shots.voice(p,id);
  if(!files)throw new StudioError('Enable the Studio Library to use a recording.',409);
  if(jobs>=4)throw new StudioError('Several recordings are already loading. Try again shortly.',409);
  jobs++;
  let dir;
  try{
    dir=await mkdtemp(join(tmpdir(),'gb-stage-voice-'));
    const path=join(dir,'voice.bin');
    await files.stageAudio(take,path);
    const type=take.filename.toLowerCase().endsWith('.wav')?'wav':'mp3';
    const {stdout}=await run(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',[
      '-nostdin','-v','error','-protocol_whitelist','file','-f',type,'-threads','1','-i',path,
      '-map','0:a:0','-vn','-ac','1','-ar',String(sampleRate),'-t','60','-f','s16le','pipe:1'
    ],{encoding:'buffer',cwd:dir,maxBuffer:sourceFrames*perFrame*2,windowsHide:true,timeout:15000});
    if(!stdout.length||stdout.length%2)throw Error('Invalid PCM');
    shots.voice(p,id);
    return stdout;
  }catch(e){
    if(e instanceof StudioError)throw e;
    throw new StudioError('Could not read the recording. Check the pinned MP3 or WAV and FFmpeg.',409);
  }finally{
    jobs--;
    if(dir)await rm(dir,{recursive:true,force:true,maxRetries:3});
  }
}
export async function stageAudio(shots,p,files,sound,frames,balance,cues){
  let voices;
  try{
    voices=sound===undefined&&cues?{}:readVoices(sound,true);
    if(cues!==undefined)cues=readCues(cues);
  }
  catch(e){throw new StudioError(e.message);}
  const sources=new Map();
  for(const v of recordings(voices,cues)){
    if(!sources.has(v.version)){
      const bytes=await loadVoice(shots,p,files,v.version);
      const pcm=new Int16Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
      sources.set(v.version,analyze(pcm,shots.articulation?.(p,v.version)));
    }
    if(v.speech&&!sources.get(v.version).speech)throw new StudioError('Check the original speech timing before saving.',409);
    if(v.trim>=sources.get(v.version).count)throw new StudioError('Choose a start inside the recording.');
  }
  if(frames)return voiceMix(voices,sources,frames,balance,cues);
  return Object.fromEntries(Object.entries(voices).map(([key,v])=>{
    const {count,peaks}=sources.get(v.version);
    const duration=Math.min(576,count-v.trim,v.length||576);
    const peak=Math.round(100*Math.max(...peaks.slice(v.trim,v.trim+duration)));
    return [key,{duration,peak}];
  }));
}
