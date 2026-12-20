import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {StudioError} from '../studio-fields.mjs';
import {stageThreeFiles} from '../environment-three.mjs';
import {portableWorld} from '../portable-world.mjs';
import {publicScene,sceneFields,rubric} from './scene.mjs';
import {stage} from './page.mjs';

const id='[0-9a-f]{8}(?:-[a-f0-9]{4}){3}-[0-9a-f]{12}';
export const storyLabRoute=new RegExp(`^/studio/projects/(${id})/story-lab(?:/(new)|/(${id})(?:/(edit|review|board|export))?)?$`);
export const sceneModules=['rehearsal.mjs','player.mjs','room.mjs','sound.mjs'];

function input({id,parent,fact,...scene}){
  for(const [key,[,rule]] of Object.entries(sceneFields))if(Array.isArray(rule)){
    if(!/^(?:0|[1-9]\d{0,3})$/u.test(scene[key]))throw new StudioError('Use whole frame numbers.');
    scene[key]=Number(scene[key]);
  }
  if(fact&&fact!=='none'&&!/^[a-f0-9-]{36}\.[1-9]\d{0,14}$/u.test(fact))throw new StudioError('Choose a current fact.');
  return {id,parent:parent||null,fact:!fact||fact==='none'?null:{id:fact.split('.')[0],version:Number(fact.split('.')[1])},scene};
}

export async function offlineScene(scene){
  const scratch=await mkdtemp(join(tmpdir(),'gb-night-signal-'));
  try{
    const paths=[...sceneModules.map(name=>[name,name]),['stage.css','player.css'],
      ['offline.mjs','scene.mjs'],['../portable-data.mjs','portable-data.mjs']];
    const modules=[];
    await stageThreeFiles(scratch,paths.map(([file,name])=>[new URL(file,import.meta.url),name]),modules);
    const html=`<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>Story rehearsal</title><link rel="stylesheet" href="./player.css"></head>
      <body class="sl-offline"><main class="sl"><h1 data-title></h1>${stage()}</main></body></html>`;
    await writeFile(join(scratch,'index.html'),html);
    await writeFile(join(scratch,'scene.json'),JSON.stringify(publicScene(scene)));
    const output=await portableWorld({directory:scratch,scratch,modules,files:['scene.json']});
    return await readFile(join(output,'index.html'));
  }finally{await rm(scratch,{recursive:true,force:true})}
}

export async function serveStoryLab([,p,blank,id,op],tools){
  const {store,request,response,query,formData,check,redirect,page,render}=tools;
  const project=store.project(p),lab=store.storyLab;
  const root='/studio/projects/'+p,base=root+'/story-lab';
  if(query.size&&!(blank&&request.method==='GET'&&query.size===1&&query.has('fact')))throw new StudioError('Open a single take.');
  if(request.method==='GET'&&(!op||op==='edit')){
    const take=id?lab.open(p,id):null;
    const sources=lab.sources(p);
    const seed=query.has('fact')?sources.find(f=>f.id+'.'+f.version===query.get('fact')):null;
    if(query.has('fact')&&!seed)throw new StudioError('Choose a current fact that applies to the whole project in film and play.',409);
    if(op==='edit'&&take.latest!==id)throw new StudioError('Revise the most recent take.',409);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'");
    return page(response,render({base,project,items:lab.list(p),take,edit:!take||op==='edit',blank,
      sources,seed,history:id?lab.history(p,id):[],next:randomUUID(),
      previous:take?.parent?lab.open(p,take.parent):null}));
  }
  if(request.method==='POST'&&!blank){
    if(!id){
      const fields=await formData(request,100000,['id','parent','fact',...Object.keys(sceneFields)]);
      check();
      const saved=lab.save(p,input(fields));
      return redirect(response,base+'/'+saved.id);
    }
    if(op==='review'){
      const {id:reviewId,prior,note,decision,...answers}=await formData(request,9600,
        ['id','prior','note','decision',...Object.keys(rubric)]);
      check();
      lab.review(p,id,{id:reviewId,prior:prior||null,note,decision,answers});
      return redirect(response,base+'/'+id+'#review');
    }
    if(op==='board'||op==='export'){
      const {review}=await formData(request,120,['review']);
      const current=()=>{
        check();
        const saved=lab.open(p,id);
        if(saved.latest!==id||saved.status!=='approved'||saved.reviews[0].id!==review||saved.checks.blocks.length)
          throw new StudioError('Check the current source and approval before continuing.',409);
        return saved;
      };
      const saved=current();
      if(op==='board'){
        const board=lab.board(p,id);
        return redirect(response,root+'/content/storyboards/'+board.id+'/1');
      }
      const bytes=await offlineScene(saved.scene);
      current();
      return response.writeHead(200,{'Content-Type':'application/octet-stream',
        'Content-Disposition':'attachment; filename="gamebrain-story-v'+saved.version+'.html"'}).end(bytes);
    }
  }
  throw new StudioError('Choose a saved scene.',405);
}
