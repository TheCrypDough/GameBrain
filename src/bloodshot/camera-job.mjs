import {bloodshotRelease} from './release.mjs';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {StudioError} from '../studio-fields.mjs';
import {matchingArgs,matchedCamera} from '../rooms/camera-fit.mjs';
import {runPreviewCommand} from './preview.mjs';

// Numeric, room-local coordinates only. No paths, media or caller CLI flags.
export function cameraJob(host,{scratchRoot}){
  return async function fit({alignment,response,check}){
    let input,args,dir;
    try{input=JSON.parse(alignment);}
    catch{throw new StudioError('Check the camera and matching points.');}
    try{args=matchingArgs(input);}
    catch(error){throw new StudioError(error.message);}
    const controller=new AbortController(),{signal}=controller;
    const stop=()=>controller.abort();
    response.once('close',stop);
    const current=()=>{check();if(response.destroyed||signal.aborted)throw Error();};
    try{
      current();
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      dir=await mkdtemp(join(scratchRoot,'bloodshot-'));
      if(!bloodshotRelease(await runPreviewCommand(host,dir,['--version'],signal,10000)))throw Error();
      current();
      const result=JSON.parse(await runPreviewCommand(host,dir,args,signal,15000));
      current();
      try{return matchedCamera(result,input);}
      catch(error){throw new StudioError(error.message,409);}
    }catch(error){
      if(!response.destroyed)throw error instanceof StudioError?error:
        new StudioError('Check Bloodshot 0.1.1 or 0.1.2 on the Studio host and use landmarks at different depths.',409);
    }finally{
      response.off('close',stop);
      if(dir)await rm(dir,{recursive:true,force:true,maxRetries:3});
    }
  };
}
