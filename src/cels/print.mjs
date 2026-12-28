import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {StudioError} from '../studio-fields.mjs';
import {encode} from '../film-print/encode.mjs';
import {formats,readClip,exposures} from './model.mjs';

const modules=new Map(['frame','model','paint'].map(name=>['/'+name+'.mjs',new URL('./'+name+'.mjs',import.meta.url)]));

export async function printCels({record,check,save},{progress,scratchRoot,pageFor,executable,probe,browser,env}){
  const {clip}=record;
  const {poses,frames}=exposures(readClip(clip));
  const {size,back,paper,fps}=clip;
  const [width,height]=formats[size];
  const plan={size,back,paper,poses:clip.poses.map(({ink,paint})=>({ink,paint}))};
  const budget=60000+180*frames;
  let work,engine,timer;
  try{
    check();
    await mkdir(scratchRoot,{recursive:true,mode:0o700});
    work=await mkdtemp(join(scratchRoot,'cel-'));
    const {chromium}=await import('playwright-core');
    engine=await chromium.launch({executablePath:browser,chromiumSandbox:true,timeout:15000,env});
    timer=setTimeout(()=>engine.close().catch(()=>{}),budget);
    const page=await pageFor(engine,plan,modules,'image/png');
    // Draw each pose just once. Only one PNG and the encoder pipe are needed,
    // even for a long hold. There is no trace image, guide or onion skin here.
    async function* stream(){
      for(const row of poses){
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
    const output=await encode({work,executable,probe,frames,fps,width,height,stream:stream(),timeout:budget,silentDrawing:true});
    const runtime='Chromium '+engine.version().replace(/[^0-9.]/gu,'').slice(0,28);
    clearTimeout(timer);
    await engine.close();engine=null;
    check();
    return await save({path:output.path,filename:'animation.mp4'},
      {id:record.id,frames,fps,width,height,bytes:output.bytes,runtime});
  }catch(error){
    if(error instanceof StudioError)throw error;
    throw new StudioError('Could not finish the movie. Check local Chromium, FFmpeg and ffprobe. Your drawings remain saved.',409);
  }finally{
    clearTimeout(timer);
    if(engine)await engine.close().catch(()=>{});
    if(work)await rm(work,{recursive:true,force:true,maxRetries:3});
  }
}
