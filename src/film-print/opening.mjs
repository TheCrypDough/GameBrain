import {createHash} from 'node:crypto';
import {createWriteStream} from 'node:fs';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {pipeline} from 'node:stream/promises';
import {StudioError} from '../studio-fields.mjs';
import {readChunks} from '../studio-files.mjs';
import {encodedMovie,outputOptions,reelDimensions} from './encode.mjs';

const run=promisify(execFile);
const fps=24;

// Stage a private snapshot under a worker-controlled name. Never pass
// Library paths or the original file to a movie player or a filter.
export async function copyMovie(files,asset,path,check){
  await files.withVerifiedVersion(asset,async handle=>{
    const digest=createHash('sha256');
    async function* bytes(){
      let count=0;
      for await(const data of readChunks(handle,0,asset.size-1)){
        if(count++%32===0)check();
        digest.update(data);
        yield data;
      }
    }
    await pipeline(bytes(),createWriteStream(path,{flags:'wx',mode:0o600}));
    if(digest.digest('hex')!==asset.sha256)throw Error('Source changed');
  });
}

export async function printOpening({opening,libraryFiles,check,save},{scratchRoot,executable,probe}){
  const {frame,fromFrame=0,frames:full,format,asset}=opening;
  const frames=frame+1-fromFrame;
  if(!Number.isSafeInteger(fromFrame)||fromFrame<0||!Number.isSafeInteger(frame)||frame<fromFrame||
      !Number.isSafeInteger(full)||frame>=full||full>4320||
      !['landscape','portrait'].includes(format)||![undefined,'1080p'].includes(opening.quality)||
      !Number.isSafeInteger(asset.size)||asset.size<=0||asset.size>=256*1024*1024)
    throw new StudioError('Check the chapter movie and its final frame.',409);
  let work;
  try{
    check();
    await mkdir(scratchRoot,{recursive:true,mode:0o700});
    work=await mkdtemp(join(scratchRoot,'opening-'));
    const input=join(work,'reel.mp4'),path=frames===full?input:join(work,'opening.mp4');
    await copyMovie(libraryFiles,asset,input,check);
    check();
    if(frames!==full){
      // Stream copy could include a later keyframe or stop early. Trim the
      // decoded picture and its matching 2,000 audio samples per frame.
      const args=['-v','error','-nostdin','-protocol_whitelist','file','-f','mov','-threads','2','-i',input,
        '-filter_threads','1','-vf','trim=start_frame='+fromFrame+':end_frame='+(frame+1)+',setpts=PTS-STARTPTS',
        '-af','atrim=start_sample='+(fromFrame*48000/fps)+':end_sample='+((frame+1)*48000/fps)+',asetpts=PTS-STARTPTS',...outputOptions(path,'0:a:0')];
      await run(executable,args,{windowsHide:true,timeout:opening.quality?240000:120000,maxBuffer:32768});
      check();
    }
    const [width,height]=reelDimensions(opening);
    const output=await encodedMovie({path,probe,frames,fps,width,height});
    check();
    return await save({path},{version:1,status:'verified',closed:true,source:asset.sha256,...(fromFrame&&{fromFrame}),frames,fps,bytes:output.bytes});
  }catch(error){
    if(error instanceof StudioError)throw error;
    throw new StudioError('Check the pinned chapter movie and local FFmpeg. The saved movie is unchanged.',409);
  }finally{
    if(work)await rm(work,{recursive:true,force:true,maxRetries:3});
  }
}
