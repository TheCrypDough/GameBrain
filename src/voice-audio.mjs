import {execFile} from 'node:child_process';
import {mkdir,mkdtemp,open,readFile,rm,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {saveSnapshot} from './private-media.mjs';
import {StudioError} from './studio-fields.mjs';

const execute=promisify(execFile);
const flags=['-hide_banner','-nostdin','-v','error','-xerror','-protocol_whitelist','file'];
const pcm=['-ac','1','-ar','44100','-f','s16le'];
const ms=samples=>Math.round(samples*1000/44100);
const limit=20*60*44100;
const shorter=()=>new StudioError('Keep one listening copy under 20 minutes. Try fewer lines or shorter pauses.',409);
const changed=()=>new StudioError('Check each recording in Studio before making a listening copy.',409);

export async function decodeVoice(ffmpeg,file){
  const {stdout}=await execute(ffmpeg,[...flags,'-f','mp3','-i',file,'-map','0:a:0',...pcm,'pipe:1'],
    {timeout:30_000,windowsHide:true,encoding:'buffer',maxBuffer:44100*2*300});
  if(!stdout.length||stdout.length%2)throw changed();
  return stdout;
}

// Make one track with a single encoder delay. Measure every cue against
// the same sample clock, including pauses but excluding them from captions.
async function assemble({ffmpeg,reviewMedia,byteLimit},folder,takes,gap,check){
  const input=join(folder,'voice.mp3'),raw=join(folder,'track.raw'),output=join(folder,'track.mp3');
  const pause=Buffer.alloc(gap*44100/1000*2);
  const track=await open(raw,'wx',0o600);
  let samples=0;
  const cues=[];
  try{
    for(const {audio,playbackMs} of takes){
      check();
      if(audio?.type!=='audio/mpeg'||audio.size>byteLimit||!audio.sha256)throw changed();
      const copy=await reviewMedia.withVerified(audio,(handle,info)=>saveSnapshot(handle,info,input));
      if(copy.size!==audio.size||copy.sha256!==audio.sha256)throw changed();
      const bytes=await decodeVoice(ffmpeg,input);
      await unlink(input);
      if(ms(bytes.length/2)!==playbackMs)throw changed();
      if(samples&&pause.length){await track.writeFile(pause);samples+=pause.length/2;}
      const start=ms(samples);
      samples+=bytes.length/2;
      if(samples>=limit)throw shorter();
      cues.push({start,end:ms(samples)});
      await track.writeFile(bytes);
    }
  }finally{await track.close();}
  check();
  await execute(ffmpeg,[...flags,...pcm,'-i',raw,'-map_metadata','-1','-c:a','libmp3lame','-b:a','128k',output],
    {windowsHide:true,timeout:60_000,maxBuffer:256*1024});
  return {cues,mp3:await readFile(output)};
}

export function listeningCopy(settings){
  let busy=false;
  return async(takes,gap,check)=>{
    if(busy)throw new StudioError('Another reading is being prepared. Try again when it finishes.',409);
    if(!takes.length||takes.length>240||![0,160,350,700].includes(gap)||
      takes.some(t=>!Number.isSafeInteger(t.playbackMs)||t.playbackMs<1))throw changed();
    if(takes.reduce((n,t)=>n+t.playbackMs,0)+gap*(takes.length-1)>=ms(limit))throw shorter();
    busy=true;
    let folder;
    try{
      await mkdir(settings.scratchRoot,{recursive:true,mode:0o700});
      folder=await mkdtemp(join(settings.scratchRoot,'listening-'));
      return await assemble(settings,folder,takes,gap,check);
    }catch(e){
      if(e instanceof StudioError)throw e;
      throw new StudioError('Could not join the recordings. Check FFmpeg and free space on the Studio host.',409);
    }finally{
      try{if(folder)await rm(folder,{recursive:true,force:true,maxRetries:3});}
      finally{busy=false;}
    }
  };
}
