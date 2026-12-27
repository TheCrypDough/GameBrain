import {createWriteStream} from 'node:fs';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {StudioError} from '../studio-fields.mjs';
import {inspectMedia} from '../inspect-media.mjs';
import {encodedMovie,outputOptions,checkPrint} from './encode.mjs';

const run=promisify(execFile);
const fps=24;

// Use the two already filmed clips, never a newer Library mix, storyboard,
// or local filename. Verify both while staging them for the encoder.
async function stage(work,index,file,{webBuilds,build,check,signal},probe){
  if(!file||!Number.isSafeInteger(file.bytes)||file.bytes<=0||file.bytes>=256*1024*1024)
    throw new StudioError('Open a saved film with both original clips.',409);
  const path=join(work,index+'.mp4');
  check();
  await pipeline(webBuilds.archiveChunks(build,file),createWriteStream(path,{flags:'wx',mode:0o600}),{signal});
  check();
  const {streams}=await inspectMedia(path,{executable:probe,formatWhitelist:'mov'});
  const {width,height,frameCount:frames}=streams[0];
  if(!['1280x720','720x1280','1080x1920','1920x1080'].includes(width+'x'+height)||
    !Number.isSafeInteger(frames)||frames<1||frames>4320)throw Error('Check the shot format');
  checkPrint(streams,{width,height,frames,fps});
  return {path,width,height,frames};
}

// AAC can decode slightly beyond the final picture. Keep 2000 samples per
// frame, then add silence under any intentional hold. Reset both clocks
// after the join, including for a one-frame opening.
function joinTracks(first,ending,hold){
  const {width,height}=first;
  const fit='scale='+width+':'+height+':force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,'+
    'pad='+width+':'+height+':(ow-iw)/2:(oh-ih)/2:color=black,setsar=1';
  const audio=(index,frames,extra)=>'['+index+':a:0]atrim=end_sample='+(frames*2000)+
    ',asetpts=N/SR/TB,apad=whole_len='+((frames+extra)*2000)+'[a'+index+']';
  return [
    '[0:v:0]setsar=1,setpts=PTS-STARTPTS'+(hold?',tpad=stop_mode=clone:stop='+hold:'')+'[v0]',
    '[1:v:0]'+fit+',setpts=PTS-STARTPTS[v1]',
    audio(0,first.frames,hold),audio(1,ending.frames,0),
    '[v0][v1]concat=n=2:v=1:a=0,settb=1/24,setpts=N[v]',
    '[a0][a1]concat=n=2:v=0:a=1,asetpts=N/SR/TB[a]'
  ].join(';');
}

export async function printEnding(job,{scratchRoot,executable,probe}){
  const {files,hold,check,save,signal}=job;
  if(!Number.isInteger(hold)||hold<0||hold>240||files.length!==2)
    throw new StudioError('Choose a hold of 0 to 240 frames.');
  let work;
  try{
    check();
    await mkdir(scratchRoot,{recursive:true,mode:0o700});
    work=await mkdtemp(join(scratchRoot,'ending-'));
    const first=await stage(work,0,files[0],job,probe);
    const ending=await stage(work,1,files[1],job,probe);
    check();
    const path=join(work,'Film.mp4');
    const input=file=>['-protocol_whitelist','file','-f','mov','-threads','2','-i',file.path];
    const args=['-v','error','-nostdin','-filter_complex_threads','1',...input(first),...input(ending),
      '-filter_complex',joinTracks(first,ending,hold),'-r','24',...outputOptions(path,'[a]','[v]')];
    await run(executable,args,{signal,windowsHide:true,timeout:300000,maxBuffer:32768});
    check();
    const {width,height}=first,frames=first.frames+hold+ending.frames;
    const result=await encodedMovie({path,probe,frames,fps,width,height});
    check();
    return await save(result,{frames,width,height,first:first.frames,ending:ending.frames,hold});
  }catch(error){
    if(error instanceof StudioError)throw error;
    throw new StudioError('Check both saved clips and local FFmpeg. The playable film is unchanged.',409);
  }finally{
    if(work)await rm(work,{recursive:true,force:true,maxRetries:3});
  }
}
