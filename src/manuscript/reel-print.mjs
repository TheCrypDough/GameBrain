import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {StudioError} from '../studio-fields.mjs';
import {artwork} from '../motion/artwork.mjs';
import {typeStage} from '../motion/printer.mjs';
import {encode,reelDimensions} from '../film-print/encode.mjs';
import {encodeClips} from './clip-print.mjs';

// Executed in a fresh offline browser. Inputs are text or an opaque slot in
// the page's private image map. Do not load project code or interpret HTML.
async function draw({width,height,cards,scale}){
  const {loadType}=await import('/motion/picture.mjs');
  await loadType();
  const page=document.createElement('canvas');
  // Layout in the same logical units so line breaks and margins survive
  // the size change. Text and photos rasterize directly at output density.
  page.width=width;
  page.height=height;
  width/=scale;
  height/=scale;
  const ctx=page.getContext('2d',{alpha:false});
  ctx.scale(scale,scale);
  const tall=height>width;
  const edge=tall?64:96,w=width-edge*2;
  const graphemes=new Intl.Segmenter(undefined,{granularity:'grapheme'});
  function block(text,font,start,max){
    for(let size=start;size>=20;size-=2){
      const family='700 '+size+'px '+font+', sans-serif';
      ctx.font=family;
      const lines=[];
      let line='';
      for(const word of text.trim().split(/\s+/gu)){
        const next=line?line+' '+word:word;
        if(ctx.measureText(next).width<=w){line=next;continue}
        if(line)lines.push(line);
        line='';
        for(const {segment} of graphemes.segment(word)){
          if(line&&ctx.measureText(line+segment).width>w){lines.push(line);line=''}
          line+=segment;
        }
      }
      if(line)lines.push(line);
      const leading=size*1.3;
      if(lines.length*leading<=max)return {family,lines,leading,span:lines.length*leading};
    }
    throw Error('The direction will not fit.');
  }
  function write({family,lines,leading},y,color){
    ctx.fillStyle=color;ctx.font=family;
    for(const [i,line] of lines.entries())ctx.fillText(line,edge,y+i*leading,w);
  }
  function card({title,picture},n){
    const background=ctx.createLinearGradient(0,0,width,height);
    background.addColorStop(0,'#192e32');background.addColorStop(.62,'#0c151b');background.addColorStop(1,'#192028');
    ctx.fillStyle=background;ctx.fillRect(0,0,width,height);
    ctx.textAlign='left';ctx.textBaseline='top';
    ctx.fillStyle='#95dac7';ctx.font='700 26px GameBrainBarlow, sans-serif';
    ctx.fillText('SHOT   0'+n+'    /    03',edge,edge*.8);
    for(let i=0;i<3;i++){
      ctx.fillStyle=i===n-1?'#edb979':'#495b60';
      ctx.fillRect(edge+i*(w+12)/3,height-edge*.9,(w-24)/3,5);
    }
    const name=block(title,'GameBrainBarlow',tall?44:40,height*.19);
    const line=block(picture,'GameBrainFraunces',tall?54:58,height*(tall?.56:.46));
    const start=(height-name.span-line.span-24)/2+12;
    write(name,start,'#edb979');
    write(line,start+name.span+24,'#fbf6ec');
  }
  const rendered=[];
  for(const [i,cue] of cards.entries()){
    if(!cue){rendered.push(null);continue}
    if(cue.image){
      const input=await fetch('/images/'+i);
      if(!input.ok)throw Error('Missing still');
      const photo=await createImageBitmap(await input.blob());
      const factor=Math.min(width/photo.width,height/photo.height);
      const w=photo.width*factor,h=photo.height*factor;
      ctx.fillStyle='#000';ctx.fillRect(0,0,width,height);
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(photo,(width-w)/2,(height-h)/2,w,h);
      photo.close();
    }else card(cue,i+1);
    rendered.push(page.toDataURL('image/jpeg',.96).split(',')[1]);
  }
  return rendered;
}

export async function printReel({job,check,save,studio,libraryFiles,p},{progress,browser,scratchRoot,executable,probe,env}){
  const {plan,stamp}=job,{shots,frames,fps}=plan;
  const director=job.source==='director';
  // Native chapter boards have three cards. Director can mark the first
  // frame of one clip or bring an ordered edit, without any text cards.
  const valid=director?shots.length>=1&&shots.length<=12&&shots.every(s=>!!s.image!==!!s.clip&&!s.effect):shots.length===3;
  const maxShot=director&&shots.length===1&&shots[0].clip?4320:1440;
  if(!valid||![undefined,'1080p'].includes(plan.quality)||!Number.isInteger(frames)||frames<1||frames>4320||fps!==24||
    !['landscape','portrait'].includes(plan.format)||shots.at(-1).end!==frames||
    shots.some((s,i)=>!Number.isInteger(s.end)||s.start!==(shots[i-1]?.end??0)||s.end<=s.start||s.end-s.start>maxShot))
    throw new StudioError(director?'Check the selected shots and marked frame.':'Reopen the three saved shots.',409);
  const [width,height]=reelDimensions(plan);
  const full=plan.quality==='1080p',scale=full?1.5:1;
  const budget=60000+frames*(full?210:100),start=performance.now();
  let work,runtime,pictures;
  try{
    check();
    const art=new Map(),cards=[];
    for(const [i,shot] of shots.entries()){
      if(shot.clip)cards.push(null);
      else if(shot.image){
        const image=await artwork(studio,p,libraryFiles,shot.image.id);
        check();
        art.set('/images/'+i,image);
        cards.push({image:true});
      }else cards.push({title:shot.title,picture:shot.picture});
    }
    await mkdir(scratchRoot,{recursive:true,mode:0o700});
    work=await mkdtemp(join(scratchRoot,'chapter-'));
    if(cards.some(Boolean)){
      const {chromium}=await import('playwright-core');
      const engine=await chromium.launch({executablePath:browser,chromiumSandbox:true,timeout:15000,env});
      const timer=setTimeout(()=>engine.close().catch(()=>{}),30000);
      try{
        runtime='Chromium '+engine.version().replace(/[^0-9.]/g,'').slice(0,28);
        const page=await typeStage(engine,{width,height},art);
        pictures=(await page.evaluate(draw,{width,height,cards,scale})).map(encoded=>encoded&&Buffer.from(encoded,'base64'));
      }finally{
        clearTimeout(timer);
        await engine.close();
      }
    }else{
      runtime='FFmpeg';
    }
    check();
    async function* stream(){
      for(const [i,shot] of shots.entries()){
        const jpeg=pictures[i];
        if(!jpeg?.length||jpeg.length>4096000)throw Error('Picture size');
        for(let f=shot.start;f<shot.end;f++){
          if(f%24===0)check();
          yield jpeg;
          progress.done=f+1;
        }
      }
    }
    const options={work,executable,probe,frames,fps,width,height,timeout:budget};
    const output=shots.some(s=>s.clip||s.effect)?
      await encodeClips({...options,shots,pictures,progress,libraryFiles,check}):
      await encode({...options,pcm:new Int16Array(frames*48000/fps),stream:stream()});
    check();
    const report={version:full?2:1,...(full&&{quality:plan.quality}),status:'verified',closed:true,runtime,budget,elapsed:Math.ceil(performance.now()-start),
      stamp,frames,fps,bytes:output.bytes};
    return await save({path:output.path,filename:'chapter-rehearsal.mp4'},report);
  }catch(error){
    if(error instanceof StudioError)throw error;
    throw new StudioError('The rehearsal could not finish. Check the pinned media, Chromium and FFmpeg on the Studio host.',409);
  }finally{
    if(work)await rm(work,{recursive:true,force:true,maxRetries:3});
  }
}
