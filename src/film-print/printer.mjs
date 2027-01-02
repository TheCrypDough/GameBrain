import {mkdir,mkdtemp,readFile,rm} from 'node:fs/promises';
import {accessSync,constants,statSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {StudioError} from '../studio-fields.mjs';
import {filmScore,filmStamp} from '../story-lab/film.mjs';
import {openingFilm} from '../story-lab/first-cut.mjs';
import {setModules} from '../story-lab/location.mjs';
import {encode} from './encode.mjs';
import {printOpening} from './opening.mjs';
import {printEnding} from './ending.mjs';
import {printSoundMovie} from './sound-movie.mjs';
import {printLabels,printMotion} from '../motion/printer.mjs';
import {printPlaythrough} from '../systems/reel-print.mjs';
import {printSprites} from '../figure/atlas-print.mjs';
import {printHighlight} from '../encounter/clip-print.mjs';
import {printTitle} from '../titles/print.mjs';
import {printLandscape} from '../landscape/movie-print.mjs';
import {printStage} from '../figure/stage-print.mjs';
import {printActor} from '../figure/print.mjs';
import {printCels} from '../cels/print.mjs';
import {printPlanes} from '../multiplane/print.mjs';
import {printChoices} from '../multiplane/game-export.mjs';
import {printTake} from '../light-table/print.mjs';
import {printReel} from '../manuscript/reel-print.mjs';
import {importTake} from '../manuscript/reel-intake.mjs';
import {acceptPlan} from '../scout/delivery.mjs';
import {attest,soundtrack} from '../splats/delivery.mjs';
import {printBackdrop} from '../splats/backdrop.mjs';
import {music as scoutScore} from '../scout/music.mjs';
import {score as streetScore} from '../street/sound.mjs';
import {streetFilm,streetStamp} from '../street/film.mjs';
import {attest as walkStamp,audio as walkScore} from '../rooms/film.mjs';
import {blockFilm,blockStamp,blockScore} from '../blocks/film.mjs';

// Never open Studio or run project code. An empty browser profile receives
// only these installed modules and a plain description of the filmed route.
const three=new URL(import.meta.resolve('three'));
const files=new Map([
  ['/frame.mjs',new URL('../story-lab/film-frame.mjs',import.meta.url)],
  ['/coast.mjs',new URL('../story-lab/coast.mjs',import.meta.url)],
  ['/room.mjs',new URL('../story-lab/room.mjs',import.meta.url)],
  ...setModules.map(name=>['/'+name+'.mjs',new URL('../rooms/'+name+'.mjs',import.meta.url)]),
  ['/vendor/three.module.js',three],
  ['/vendor/three.core.js',new URL('three.core.js',three)]
]);
const openingFiles=new Map([
  ['/frame.mjs',new URL('../story-lab/first-frame.mjs',import.meta.url)],
  ...['first-look','first-picture','scene','rehearsal'].map(name=>['/'+name+'.mjs',new URL('../story-lab/'+name+'.mjs',import.meta.url)])
]);
const walkFiles=new Map([
  ['/frame.mjs',new URL('../rooms/film-frame.mjs',import.meta.url)],
  ...['flights','stair-mesh','world','surface','daylight','geometry','mesh','shell','navigation','furnish']
    .map(name=>['/'+name+'.mjs',new URL('../rooms/'+name+'.mjs',import.meta.url)]),
  ...[...files].filter(([key])=>key.startsWith('/vendor/'))
]);
const blockFiles=new Map([
  ...['frame','stage','palette','volume','model','surface','ocean']
    .map(name=>['/'+name+'.mjs',new URL('../blocks/'+name+'.mjs',import.meta.url)]),
  ...[...files].filter(([key])=>key.startsWith('/vendor/'))
]);
const streetFiles=new Map([
  ...['frame','world','light','mesh','plan','kit'].map(name=>['/'+name+'.mjs',new URL('../street/'+name+'.mjs',import.meta.url)]),
  ...[...files].filter(([key])=>key.startsWith('/vendor/'))
]);
const splatFiles=new Map(['frame','renderer','pass'].map(name=>['/'+name+'.mjs',new URL('../splats/'+name+'.mjs',import.meta.url)]));
const scoutFiles=new Map([
  ...['frame','unpack','view','festival','field','plan'].map(name=>['/'+name+'.mjs',new URL('../scout/'+name+'.mjs',import.meta.url)]),
  ...[...files].filter(([key])=>key.startsWith('/vendor/'))
]);
const origin='https://studio.invalid';
function checkBrowserEnvironment(){
  const names=/^(?:HOME|USERPROFILE|USER|LOGNAME|TMPDIR|TEMP|TMP|PATH|SystemDrive|SystemRoot|ComSpec|LOCALAPPDATA|APPDATA|ProgramFiles|ProgramData|WINDIR|XDG_RUNTIME_DIR|LANG|LC_ALL|DISPLAY|WAYLAND_DISPLAY)$/i;
  return Object.fromEntries(Object.entries(process.env).filter(([k])=>names.test(k)));
}
async function pageFor(browser,plan,modules,mime='image/jpeg',photo,model){
  const plates=photo instanceof Map?[...photo.keys()]:[];
  const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1,offline:true,serviceWorkers:'block'});
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin||url.search)return route.abort();
    if(model)for(const [slot,item] of model){
      if(url.pathname==='/'+slot+'.glb')return route.fulfill({contentType:'model/gltf-binary',body:item.bytes});
    }
    for(const [index,slot] of plates.entries())if(url.pathname==='/plate/'+index){
      const item=photo.get(slot);
      return route.fulfill({contentType:item.type,body:item.bytes});
    }
    if(photo&&!(photo instanceof Map)&&url.pathname==='/backdrop')return route.fulfill({contentType:photo.type,body:photo.bytes});
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',
      headers:{'Content-Security-Policy':"default-src 'none'; script-src 'self'; base-uri 'none'; form-action 'none'"+(model?"; connect-src 'self' blob:; img-src blob:":photo?"; connect-src 'self'":'')},
      body:'<!doctype html><meta charset="utf-8"><body></body>'});
    const file=modules.get(url.pathname);
    if(!file)return route.abort();
    return route.fulfill({contentType:'text/javascript',body:Buffer.isBuffer(file)?file:await readFile(file)});
  });
  await page.goto(origin+'/',{timeout:10000});
  await page.evaluate(async({plan,mime,background,slots,plates})=>{
    const {setup}=await import('/frame.mjs');
    const picture=setup(plan);
    for(const slot of slots)await picture.loadModel('/'+slot+'.glb',slot);
    if(background)await picture.loadImage('/backdrop');
    for(const [index,slot] of plates.entries())await picture.loadImage('/plate/'+index,slot);
    window.studioFrame=n=>picture(n).toDataURL(mime,.94).split(',')[1];
  },{plan,mime,background:!!photo&&!(photo instanceof Map),slots:model?[...model.keys()]:[],plates});
  return page;
}

// Prefer the configured browser. The isolated tour can use an ordinary
// system installation without inheriting a personal profile or executable.
export function filmBrowser(selected=process.env.GAMEBRAIN_BROWSER_EXECUTABLE){
  const standard=process.platform==='win32'?[
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  ]:process.platform==='darwin'?['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']:
    ['/usr/bin/chromium','/usr/bin/google-chrome-stable','/usr/bin/google-chrome'];
  try{
    import.meta.resolve('playwright-core');
    return (selected?[selected]:standard).find(path=>{
      if(!isAbsolute(path))return false;
      try{
        accessSync(path,constants.X_OK);
        return statSync(path).isFile();
      }catch{return false}
    });
  }catch{return undefined}
}

export function createFilmPrinter({scratchRoot,enabled,browser,
  executable=process.env.GAMEBRAIN_FFMPEG??'ffmpeg',probe=process.env.GAMEBRAIN_FFPROBE??'ffprobe'}){
  let current;
  const ready=!!(enabled&&scratchRoot&&browser&&isAbsolute(browser));
  return {
    ready,
    progress(key){
      return current?.key===key?{done:current.done,total:current.total}:null;
    },
    labels:ready?async job=>{
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:job.key,done:0,total:job.items.length};
      try{
        return await printLabels(job,{browser,env:checkBrowserEnvironment()});
      }catch(error){
        if(error instanceof StudioError)throw error;
        throw new StudioError('Could not draw the on-screen labels. Check their length and the local browser.',409);
      }finally{current=null}
    }:null,
    soundMovie:enabled&&scratchRoot?async job=>{
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:job.key,done:0,total:job.frames};
      try{
        return await printSoundMovie(job,{scratchRoot,executable,probe});
      }finally{current=null}
    }:null,
    // Assembling two finished clips needs local FFmpeg but no browser.
    ending:enabled&&scratchRoot?async job=>{
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:job.key,done:0,total:2};
      try{
        return await printEnding(job,{scratchRoot,executable,probe});
      }finally{current=null}
    }:null,
    async opening(request){
      if(!ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:request.key,done:0,total:request.total};
      try{
        return await printOpening(request,{scratchRoot,executable,probe});
      }finally{current=null}
    },
    async take(job){
      if(!ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
      if(current)throw new StudioError('The film worker is busy. Try again when it finishes.',409);
      current={key:job.key,done:0,total:1};
      try{
        return await importTake(job,{scratchRoot,executable,probe});
      }finally{current=null}
    },
    async playthrough(job){
      if(!ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:job.key,done:0,total:job.record.plan.frames};
      try{
        return await printPlaythrough(job,{progress:current,scratchRoot,browser,executable,probe,pageFor,env:checkBrowserEnvironment()});
      }finally{current=null}
    },
    async backdrop(job){
      if(!ready)throw new StudioError('Enable the local browser renderer on the Studio host.',409);
      if(current)throw new StudioError('The local renderer is busy. Try again when it finishes.',409);
      current={key:job.key,done:0,total:1};
      try{return await printBackdrop(job,{browser,pageFor,env:checkBrowserEnvironment()});}
      finally{current=null;}
    },
    async sprites(job){
      if(!ready)throw new StudioError('Enable the local browser renderer on the Studio host.',409);
      if(current)throw new StudioError('The local renderer is busy. Try again when it finishes.',409);
      current={key:job.key,done:0,total:1};
      try{return await printSprites(job,{browser,pageFor,env:checkBrowserEnvironment()});}
      finally{current=null;}
    },
    async choices(job){
      if(!ready)throw new StudioError('Enable the local browser renderer on the Studio host.',409);
      if(current)throw new StudioError('The local renderer is busy. Try again when it finishes.',409);
      current={key:job.key,done:0,total:1};
      try{return await printChoices(job,{browser,pageFor,env:checkBrowserEnvironment()});}
      finally{current=null;}
    },
    async title(job){
      if(!ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:job.key,done:0,total:job.record.frames};
      try{
        return await printTitle(job,{progress:current,scratchRoot,browser,executable,probe,pageFor,env:checkBrowserEnvironment()});
      }finally{current=null;}
    },
    async landscape(job){
      if(!ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:job.key,done:0,total:job.record.frames};
      try{
        return await printLandscape(job,{progress:current,scratchRoot,browser,executable,probe,pageFor,env:checkBrowserEnvironment()});
      }finally{current=null;}
    },
    async stage(job){
      if(!ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:job.key,done:0,total:job.record.frames};
      try{
        return await printStage(job,{progress:current,scratchRoot,browser,executable,probe,pageFor,env:checkBrowserEnvironment()});
      }finally{current=null;}
    },
    async highlight(job){
      if(!ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:job.key,done:0,total:job.record.frames};
      try{
        return await printHighlight(job,{progress:current,scratchRoot,browser,executable,probe,pageFor,env:checkBrowserEnvironment()});
      }finally{current=null;}
    },
    async actor(job){
      if(!ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:job.key,done:0,total:job.record.frames};
      try{
        return await printActor(job,{progress:current,scratchRoot,browser,executable,probe,pageFor,env:checkBrowserEnvironment()});
      }finally{current=null}
    },
    async lightTable(job){
      if(!ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:job.key,done:0,total:job.record.frames};
      try{
        return await printTake(job,{progress:current,scratchRoot,browser,executable,probe,pageFor,env:checkBrowserEnvironment()});
      }finally{current=null}
    },
    async cels(job){
      if(!ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:job.key,done:0,total:job.record.frames};
      try{
        return await printCels(job,{progress:current,scratchRoot,browser,executable,probe,pageFor,env:checkBrowserEnvironment()});
      }finally{current=null}
    },
    async planes(job){
      if(!ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:job.key,done:0,total:job.record.frames};
      try{
        return await printPlanes(job,{progress:current,scratchRoot,browser,executable,probe,pageFor,env:checkBrowserEnvironment()});
      }finally{current=null}
    },
    async chapter(request){
      if(!ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:request.key,done:0,total:request.job.plan.frames};
      try{
        return await printReel(request,{progress:current,scratchRoot,browser,executable,probe,env:checkBrowserEnvironment()});
      }finally{current=null}
    },
    async motion(job){
      if(!ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      current={key:job.key,done:0,total:0};
      try{
        return await printMotion(job,{progress:current,scratchRoot,browser,executable,probe,env:checkBrowserEnvironment()});
      }finally{current=null}
    },
    async print({key,plan,check,save,source='story',range=null}){
      if(!ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
      if(current)throw new StudioError('Another film is rendering. Try again when it finishes.',409);
      const market=source==='street',scout=source==='scout',splat=source==='splat',blocks=source==='blocks';
      const walk=source==='walk',camera=source==='camera',opening=source==='opening';
      const branching=source==='story-branch';
      const route=source==='story-route'||branching&&!!plan.segments;
      if(branching&&!range)throw new StudioError('Choose a linked movie clip.');
      if(route){
        const segments=plan.segments;
        if(range&&!branching||!Array.isArray(segments)||![1,2].includes(segments.length)||
          segments.some(s=>!s||s.clean||s.segments||s.fps!==24||!Number.isInteger(s.frames)||s.frames<36||s.frames>2160)||
          segments.reduce((sum,s)=>sum+s.frames,0)!==plan.frames)
          throw new StudioError('Preview one film route before rendering.');
      }else if(plan.segments)throw new StudioError('Choose the story route renderer.');
      if(camera?(!plan.clean||!range||(!plan.set&&plan.style!=='door')):plan.clean)
        throw new StudioError('Choose a staged camera range.');
      if(walk)walkStamp(plan);
      if(blocks){
        const safe=blockFilm(plan);
        if(blockStamp(plan)!==blockStamp(safe))throw new StudioError('Reopen this saved block version.');
        plan=safe;
      }
      if(splat)attest(plan);
      if(scout&&!acceptPlan(plan))throw new StudioError('Reopen the saved scout to render this route.');
      if(!opening&&!walk&&!blocks&&!market&&!scout&&!splat&&!camera&&!route&&!branching&&source!=='story')throw new StudioError('Choose an installed film renderer.');
      if(opening){
        let safe;
        try{
          const {opening:line,clue,cut,look}=plan.clip;
          safe=openingFilm({opening:line,clue,frames:cut,look});
        }catch{throw new StudioError('Check the two lines in your opening.')}
        if(filmStamp(safe)!==filmStamp(plan))throw new StudioError('Reopen the two-line preview.');
        plan=safe;
      }
      if(market){
        const safe=streetFilm({config:{...plan.config,name:'Street'}});
        if(streetStamp(safe)!==streetStamp(plan))throw new StudioError('Check the street camera plan.');
        plan=safe;
      }
      const job=opening?{scripts:openingFiles,score:()=>new Int16Array(plan.frames*48000/plan.fps),
        stamp:filmStamp,name:'gamebrain-opening.mp4'}:
        walk?{scripts:plan.mode==='photo'?splatFiles:walkFiles,score:()=>walkScore(plan),
        stamp:walkStamp,name:'walkthrough.mp4'}:blocks?{scripts:blockFiles,score:()=>blockScore(plan),stamp:blockStamp,name:'block-orbit.mp4'}:
        splat?{scripts:splatFiles,score:()=>soundtrack(plan),stamp:streetStamp,name:'splat-film.mp4'}:
        scout?{scripts:scoutFiles,score:()=>scoutScore(plan),stamp:streetStamp,name:'scout-film.mp4'}:
        market?{scripts:streetFiles,score:streetScore,stamp:streetStamp,name:'street-film.mp4'}:
        camera?{scripts:files,score:()=>new Int16Array(plan.frames*48000/plan.fps),stamp:filmStamp,name:'camera.mp4'}:
        {scripts:files,score:()=>filmScore(plan),stamp:filmStamp,name:'story-film.mp4'};
      const {fps,branch}=plan;
      if(!Number.isInteger(plan.frames)||plan.frames<1||plan.frames>(route?4320:2160)||fps!==24)throw new StudioError('Check the film timing.');
      const {start:first,end,offset,total}=range??{start:0,end:plan.frames,offset:0,total:plan.frames};
      const frames=end-first;
      // Per take, at most 720 opening frames and 2 x 1440 outcome frames.
      // A linked movie can contain the opening and two different follow-ups.
      if(range&&(!camera&&!branching&&source!=='story'||![first,end,offset,total].every(Number.isSafeInteger)||
        first<0||end>plan.frames||frames<1||offset<0||total>(branching?10800:4320)||total<offset+frames))
        throw new StudioError('Check the movie frame range.');
      current={key,done:offset,total};
      const start=performance.now(),budget=60000+frames*(walk||blocks||market||scout||splat||camera||plan.set||route&&plan.segments.some(s=>s.set)?850:180);
      let work,output,runtime;
      try{
        check();
        await mkdir(scratchRoot,{recursive:true,mode:0o700});
        work=await mkdtemp(join(scratchRoot,'film-'));
        const {chromium}=await import('playwright-core');
        const engine=await chromium.launch({executablePath:browser,chromiumSandbox:true,timeout:15000,env:checkBrowserEnvironment()});
        const stop=setTimeout(()=>engine.close().catch(()=>{}),budget);
        try{
          runtime='Chromium '+engine.version().replace(/[^0-9.]/g,'').slice(0,28);
          const page=await pageFor(engine,plan,job.scripts);
          check();
          async function* stream(){
            for(let i=0;i<frames;i++){
              if(i%12===0)check();
              const jpeg=await page.evaluate(n=>window.studioFrame(n),first+i);
              if(!jpeg||jpeg.length>4096000)throw Error('Frame size');
              yield Buffer.from(jpeg,'base64');
              current.done=offset+i+1;
            }
          }
          // Keep the original camera and sound clock on both sides of a cut.
          const score=job.score();
          const pcm=range?score.subarray(first*48000/fps,end*48000/fps):score;
          output=await encode({work,executable,probe,frames,fps,pcm,stream:stream(),timeout:budget});
        }finally{
          clearTimeout(stop);
          await engine.close();
        }
        check();
        const report={version:1,status:'verified',closed:true,runtime,budget,...(range&&{start:first,end}),
          elapsed:Math.ceil(performance.now()-start),stamp:job.stamp(plan),frames,fps,branch,bytes:output.bytes};
        return await save({path:output.path,filename:job.name},report);
      }catch(error){
        if(error instanceof StudioError)throw error;
        throw new StudioError('The film could not finish. Check local Chromium, WebGL and FFmpeg with H.264 and AAC. The saved take is unchanged.',409);
      }finally{
        try{if(work)await rm(work,{recursive:true,force:true,maxRetries:3})}finally{current=null}
      }
    }
  };
}
