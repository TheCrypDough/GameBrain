import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {StudioError} from '../studio-fields.mjs';
import {stageThreeFiles} from '../environment-three.mjs';
import {portableWorld} from '../portable-world.mjs';
import {publicScene,sceneFields,rubric} from './scene.mjs';
import {stage} from './page.mjs';
import {filmPlan,filmCaptions} from './film.mjs';
import {directLocation,setModules} from './location.mjs';
import {borrowedHour,tideMarks} from './borrowed-hour.mjs';
import {serveMoment} from './moment.mjs';

const id='[0-9a-f]{8}(?:-[a-f0-9]{4}){3}-[0-9a-f]{12}';
export const storyLabRoute=new RegExp(`^/studio/projects/(${id})/story-lab(?:/(new|tide|moment)|/(${id})(?:/(edit|review|board|export|render|progress|place|captions|location))?)?$`);
export const sceneModules=['rehearsal.mjs','player.mjs','coast.mjs','room.mjs','sound.mjs'];

function input({id,parent,fact,...scene}){
  for(const [key,[,rule]] of Object.entries(sceneFields))if(Array.isArray(rule)){
    if(!/^(?:0|[1-9]\d{0,3})$/u.test(scene[key]))throw new StudioError('Use whole frame numbers.');
    scene[key]=Number(scene[key]);
  }
  if(fact&&fact!=='none'&&!/^[a-f0-9-]{36}\.[1-9]\d{0,14}$/u.test(fact))throw new StudioError('Choose a current fact.');
  return {id,parent:parent||null,fact:!fact||fact==='none'?null:{id:fact.split('.')[0],version:Number(fact.split('.')[1])},scene};
}

export async function offlineScene(scene,location){
  const scratch=await mkdtemp(join(tmpdir(),'gb-night-signal-'));
  try{
    const paths=[...sceneModules.map(name=>[name,name]),['stage.css','player.css'],
      ...setModules.map(name=>['../rooms/'+name+'.mjs',name+'.mjs']),
      ['offline.mjs','scene.mjs'],['../portable-data.mjs','portable-data.mjs']];
    const modules=[];
    await stageThreeFiles(scratch,paths.map(([file,name])=>[new URL(file,import.meta.url),name]),modules);
    const html=`<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>Story rehearsal</title><link rel="stylesheet" href="./player.css"></head>
      <body class="sl-offline"><main class="sl"><h1 data-title></h1>${stage(location)}</main></body></html>`;
    await writeFile(join(scratch,'index.html'),html);
    await writeFile(join(scratch,'scene.json'),JSON.stringify(publicScene(scene,location)));
    const output=await portableWorld({directory:scratch,scratch,modules,files:['scene.json']});
    return await readFile(join(output,'index.html'));
  }finally{await rm(scratch,{recursive:true,force:true})}
}

export async function serveStoryLab([,p,blank,id,op],tools){
  if(blank==='moment')return serveMoment(p,tools);
  const {store,request,response,query,formData,check,redirect,page,render,filmPrinter,libraryFiles}=tools;
  const project=store.project(p),lab=store.storyLab;
  const root='/studio/projects/'+p,base=root+'/story-lab';
  if(query.size&&!(blank==='new'&&request.method==='GET'&&query.size===1&&query.has('fact')))throw new StudioError('Open a single take.');
  if(blank==='tide'){
    if(request.method==='GET'){
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
      const sample={scene:borrowedHour,location:directLocation(store.library.places.rooms,p,tideMarks)};
      return page(response,render({base,project,sample,items:lab.list(p),next:randomUUID()}));
    }
    if(request.method!=='POST')throw new StudioError('Open the example before saving a copy.',405);
    const {id:take}=await formData(request,100,['id']);
    check();
    const saved=lab.save(p,{id:take,parent:null,fact:null,scene:borrowedHour},tideMarks);
    return redirect(response,base+'/'+saved.id);
  }
  const canPrint=Boolean(filmPrinter?.ready&&libraryFiles);
  if(request.method==='GET'&&op==='progress'){
    const take=lab.open(p,id);
    const progress=filmPrinter?.progress(take.id)||null;
    return response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(progress));
  }
  if(request.method==='GET'&&op==='captions'){
    const take=lab.open(p,id);
    lab.approved(p,id,take.print?.review);
    const data=filmCaptions(filmPlan(take.scene,take.location));
    return response.writeHead(200,{'Content-Type':'text/vtt; charset=utf-8',
      'Content-Disposition':'attachment; filename="story-film-v'+take.version+'.vtt"'}).end(data);
  }
  if(request.method==='GET'&&(!op||op==='edit')){
    const take=id?lab.open(p,id):null;
    const sources=lab.sources(p);
    const seed=query.has('fact')?sources.find(f=>f.id+'.'+f.version===query.get('fact')):null;
    if(query.has('fact')&&!seed)throw new StudioError('Choose a current fact that applies to the whole project in film and play.',409);
    if(op==='edit'&&take.latest!==id)throw new StudioError('Revise the most recent take.',409);
    if(op==='edit'&&take.passage?.changed)throw new StudioError('Choose an approved passage for a new take first.',409);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; media-src 'self'; connect-src 'self'");
    const canPlace=take?.print&&take.print.review===take.reviews[0]?.id&&take.status==='approved'&&
      filmPlan(take.scene,take.location).canPlace&&(!take.board||store.storyboards.get(p,take.board.id).version===1);
    return page(response,render({base,project,canPrint,canPlace,items:lab.list(p),take,edit:!take||op==='edit',blank,
      sources,seed,history:id?lab.history(p,id):[],next:randomUUID(),locations:id&&!op?lab.locations(p,take?.location?.source):[],
      previous:take?.parent?lab.open(p,take.parent):null}));
  }
  if(request.method==='POST'&&!blank){
    if(!id){
      const fields=await formData(request,100000,['id','parent','fact',...Object.keys(sceneFields)]);
      check();
      const saved=lab.save(p,input(fields));
      return redirect(response,base+'/'+saved.id);
    }
    if(op==='location'){
      // A removal sends only id and source. directLocation validates the
      // complete, mutually exclusive shapes for removal and for staging.
      const staging=await formData(request,900,['id','source'],['light','control','left','right','event']);
      check();
      const saved=lab.direct(p,id,staging);
      if(request.headers.accept==='application/json')
        return response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({id:saved.id}));
      return redirect(response,base+'/'+saved.id);
    }
    if(op==='review'){
      const {id:reviewId,prior,note,decision,...answers}=await formData(request,9600,
        ['id','prior','note','decision',...Object.keys(rubric)]);
      check();
      lab.review(p,id,{id:reviewId,prior:prior||null,note,decision,answers});
      return redirect(response,base+'/'+id+'#review');
    }
    if(['board','export','render','place'].includes(op)){
      const {review}=await formData(request,120,['review']);
      const current=()=>{
        check();
        if(response.destroyed)throw new StudioError('The client disconnected. Open the scene again.',409);
        return lab.approved(p,id,review);
      };
      const saved=current();
      if(op==='render'){
        if(!canPrint)throw new StudioError('Enable Chromium and local film rendering on this host.',409);
        if(saved.print?.review!==review){
          const plan=filmPlan(saved.scene,saved.location);
          await filmPrinter.print({key:id,plan,check:current,save:(file,report)=>{
            current();
            return libraryFiles.retainGeneratedFiles([file],([snapshot])=>{
              current();
              return [lab.print(p,id,review,snapshot,report)];
            });
          }});
        }
        return redirect(response,base+'/'+id+'#film');
      }
      if(op==='place'){
        const film=saved.print;
        if(!film?.pinned||film.review!==review||!libraryFiles)throw new StudioError('Check the approved pinned film before placing it.',409);
        await libraryFiles.verify({id:film.versionId,sha256:film.sha256,size:film.size});
        current();
        const board=lab.place(p,id,review);
        return redirect(response,root+'/content/storyboards/'+board.id+'/'+board.version);
      }
      if(op==='board'){
        const board=lab.board(p,id);
        return redirect(response,root+'/content/storyboards/'+board.id+'/1');
      }
      const bytes=await offlineScene(saved.scene,saved.location);
      current();
      return response.writeHead(200,{'Content-Type':'application/octet-stream',
        'Content-Disposition':'attachment; filename="gamebrain-story-v'+saved.version+'.html"'}).end(bytes);
    }
  }
  throw new StudioError('Choose a saved scene.',405);
}
