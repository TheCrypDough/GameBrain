import {mkdir,mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {StudioError} from '../studio-fields.mjs';
import {renderShot,combine,shotPath} from './encode.mjs';
import {layoutPlan,score,timeline} from './board.mjs';
import {motionModules,renderer,signatures} from './manifest.mjs';
import {fontHash,fontUrls,readFont} from './fonts.mjs';
import {artwork} from './artwork.mjs';

const origin='https://studio.invalid';
const files=new Map(motionModules.map(file=>['/motion/'+file,new URL(file,import.meta.url)]));
files.set('/edits/lettering.mjs',new URL('../edits/lettering.mjs',import.meta.url));

export async function typeStage(browser,layout,art=new Map()){
  const {width,height}=layout;
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,offline:true,serviceWorkers:'block'});
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin||url.search)return route.abort();
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',
      headers:{'Content-Security-Policy':"default-src 'none'; script-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'"},
      body:'<!doctype html><meta charset="utf-8"><body></body>'});
    if(fontUrls.includes(url.pathname))return route.fulfill({contentType:'font/woff2',body:await readFont(url.pathname)});
    const file=files.get(url.pathname);
    if(file)return route.fulfill({contentType:'text/javascript',body:await readFile(file)});
    const image=art.get(url.pathname);
    if(image)return route.fulfill({contentType:image.type,body:image.bytes});
    return route.abort();
  });
  await page.goto(origin+'/',{timeout:10000});
  return page;
}

export async function printLabels({items,format,check},{browser,env}){
  // A fresh, offline profile reads only Studio's fonts and drawing code.
  // No footage, account state or supplied HTML enters the browser.
  const {chromium}=await import('playwright-core');
  const engine=await chromium.launch({executablePath:browser,chromiumSandbox:true,timeout:15000,env});
  const stop=setTimeout(()=>engine.close().catch(()=>{}),30000);
  try{
    const page=await typeStage(engine,{width:1280,height:720});
    const plates=[];
    for(const item of items){
      check();
      const plate=await page.evaluate(async ({item,format})=>{
        const {lettering}=await import('/edits/lettering.mjs');
        const picture=await lettering(item,format);
        return {width:picture.width,height:picture.height,bytes:picture.toDataURL('image/png').split(',')[1]};
      },{item,format});
      if(!plate.bytes||plate.bytes.length>2048000)throw Error('Check label size.');
      plates.push({...plate,bytes:Buffer.from(plate.bytes,'base64')});
    }
    check();
    return plates;
  }finally{
    clearTimeout(stop);
    await engine.close();
  }
}

async function pageFor(browser,layout,art){
  const page=await typeStage(browser,layout,art);
  await page.evaluate(async layout=>{
    const {loadType,setup}=await import('/motion/picture.mjs');
    await loadType();
    const images={};
    for(const key of ['logo','art'])if(layout.plan[key]){
      images[key]=await createImageBitmap(await (await fetch('/images/'+key)).blob());
    }
    const draw=setup(layout,images);
    window.studioFrame=n=>draw(n).toDataURL('image/jpeg',.956).split(',')[1];
  },layout);
  return page;
}

export async function printMotion({key:id,projectId:p,studio,stamp,format,sound,check,libraryFiles},
  {progress,scratchRoot,executable,probe,browser,env}){
  const start=performance.now();
  const current=()=>{check();return studio.approved(p,id,stamp)};
  const saved=current();
  if(!['silent','mix'].includes(sound))throw new StudioError('Choose silent or with sound.');
  let layout;
  try{layout=layoutPlan(saved.plan,format)}catch(error){throw new StudioError(error.message)}
  const {width,height,frames,fps}=layout;
  const previous=saved.films.find(f=>f.format===format&&f.sound===sound);
  if(previous){
    if(!previous.pinned)throw new StudioError('Pin the existing render again in the Library.',409);
    await libraryFiles.verify(previous);current();
    return previous;
  }
  progress.total=frames;
  const budget=90000+frames*220;
  const remaining=()=>{
    const ms=budget-Math.ceil(performance.now()-start);
    if(ms<1)throw new StudioError('Time limit reached. Run again to continue from completed shots.',409);
    return ms;
  };
  let work,runtime;
  const shots=[];
  try{
    const art=new Map();
    for(const [key,ref] of Object.entries(saved.assets))art.set('/images/'+key,await artwork(studio,p,libraryFiles,ref.id));
    current();
    await mkdir(scratchRoot,{recursive:true,mode:0o700});
    work=await mkdtemp(join(scratchRoot,'launch-'));
    const {chromium}=await import('playwright-core');
    const engine=await chromium.launch({executablePath:browser,chromiumSandbox:true,timeout:15000,env});
    let timeout;
    try{
      timeout=setTimeout(()=>engine.close().catch(()=>{}),remaining());
      runtime='Chromium '+engine.version().replace(/[^0-9.]/g,'').slice(0,28);
      const fingerprints=signatures(saved,format,runtime);
      let page;
      for(const shot of timeline(saved.plan)){
        const {number,start,end}=shot;
        const params={number,format,frames:end-start,fingerprint:fingerprints[number-1],runtime};
        let part=studio.findShot(current(),format,runtime,number);
        const reused=!!part;
        if(part){
          await libraryFiles.stageVideo({...part,version_id:part.id},shotPath(work,number));
        }else{
          page??=await pageFor(engine,layout,art);
          async function* stream(){
            for(let n=start;n<end;n++){
              if(n%12===0)current();
              const jpeg=await page.evaluate(frame=>window.studioFrame(frame),n);
              if(!jpeg||jpeg.length>4096000)throw Error('Frame size');
              yield Buffer.from(jpeg,'base64');
              progress.done=n+1;
            }
          }
          const file=await renderShot({work,number,width,height,executable,probe,timeout:remaining(),frames:end-start,stream:stream()});
          current();
          [part]=await libraryFiles.retainGeneratedFiles([file],([snapshot])=>{
            current();
            const row=studio.checkpoint(p,id,stamp,params,snapshot);
            if(row.sha256!==snapshot.sha256)throw new StudioError('A different render finished. Reopen the board.',409);
            return [row];
          });
        }
        progress.done=end;
        shots.push({number,input:params.fingerprint,frames:end-start,sha256:part.sha256,versionId:part.id,reused});
        current();
      }
    }finally{
      clearTimeout(timeout);
      await engine.close();
    }
    current();
    const file=await combine({work,executable,probe,width,height,frames,timeout:remaining(),pcm:score(saved.plan,sound)});
    for(const part of shots){
      const record=studio.findShot(current(),format,runtime,part.number);
      await libraryFiles.verify(record);
    }
    for(const ref of Object.values(saved.assets))await libraryFiles.verify(studio.images(p).find(row=>row.id===ref.id));
    current();remaining();
    const report={version:1,stamp,approvedAt:saved.approvedAt,width,height,frames,fps,format,sound,
      renderer,fontHash,runtime,shots,bytes:file.bytes,status:'verified',closed:true,budget,elapsed:Math.ceil(performance.now()-start)};
    const [pin]=await libraryFiles.retainGeneratedFiles([file],([snapshot])=>{
      current();
      return [studio.complete(p,id,stamp,report,snapshot)];
    });
    return pin;
  }catch(error){
    if(error instanceof StudioError)throw error;
    throw new StudioError('The launch clip stopped. Check image pins, Chromium and local FFmpeg. Retry to reuse completed shots.',409);
  }finally{
    if(work)await rm(work,{recursive:true,force:true,maxRetries:3});
  }
}
