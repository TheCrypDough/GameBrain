import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {StudioError} from '../studio-fields.mjs';
import {encode} from './encode.mjs';

// Render only fixed, installed modules. Feed each PNG into the encoder in
// order without collecting an unbounded array of images.
export async function printDrawings(job,host,sequence){
  const {record,check,save}=job;
  const {progress,scratchRoot,pageFor,executable,probe,browser,env}=host;
  const {modules,plan,width,height,frames,fps,exposures,filename}=sequence;
  const budget=60000+(sequence.webgl?620:180)*frames;
  let work,engine,timer;
  try{
    check();
    await mkdir(scratchRoot,{recursive:true,mode:0o700});
    work=await mkdtemp(join(scratchRoot,'drawing-'));
    const {chromium}=await import('playwright-core');
    engine=await chromium.launch({executablePath:browser,chromiumSandbox:true,timeout:15000,env});
    timer=setTimeout(()=>engine.close().catch(()=>{}),budget);
    const page=await pageFor(engine,plan,modules,'image/png',sequence.photo,sequence.model);
    // Draw each pose just once. Only one PNG and the encoder pipe are needed,
    // even for a long hold. There is no trace image, guide or onion skin here.
    async function* stream(){
      for(const row of exposures){
        check();
        const image=await page.evaluate(i=>window.studioFrame(i),row.index);
        if(!image||image.length>10*1024*1024)throw new Error('Drawing size');
        const frame=Buffer.from(image,'base64');
        for(let i=row.start;i<row.end;i++){
          if(i%12===0)check();
          yield frame;
          progress.done=i+1;
        }
      }
    }
    const output=await encode({work,executable,probe,frames,fps,width,height,stream:stream(),timeout:budget,
      silentDrawing:!sequence.pcm,png:true,pcm:sequence.pcm});
    const runtime='Chromium '+engine.version().replace(/[^0-9.]/gu,'').slice(0,28);
    clearTimeout(timer);
    await engine.close();engine=null;
    check();
    return await save({path:output.path,filename},
      {id:record.id,frames,fps,width,height,bytes:output.bytes,runtime});
  }catch(error){
    if(error instanceof StudioError)throw error;
    if(sequence.webgl)throw new StudioError('Check WebGL 2 in local Chromium, FFmpeg and ffprobe. The saved shot is unchanged.',409);
    throw new StudioError('Could not finish the movie. Check local Chromium, FFmpeg and ffprobe. Your saved work is unchanged.',409);
  }finally{
    clearTimeout(timer);
    if(engine)await engine.close().catch(()=>{});
    if(work)await rm(work,{recursive:true,force:true,maxRetries:3});
  }
}
