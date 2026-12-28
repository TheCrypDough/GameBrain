import {randomUUID} from 'node:crypto';
import {serveReel} from './reel-route.mjs';
import {gameHTML,downloadSystemsKit} from './export.mjs';
import {workflows} from '../workspace/workflows.mjs';
import {StudioError,required} from '../studio-fields.mjs';

export async function serveSystems([,p,id,kit,before],tools){
  const {request,response,store,query,page,render,reply,formData,check}=tools;
  if(kit==='film')return serveReel(p,id,tools);
  const project=store.project(p);
  const from=query.get('from');
  if(query.size&&(id||before||!from||query.size!==1||request.method!=='GET'))
    throw new StudioError('Open a system or choose a crew from this project.');
  if(kit==='build'){
    if(request.method!=='POST')throw new StudioError('Choose Build game from a saved version.',405);
    const {webBuilds}=tools;
    if(!webBuilds)throw new StudioError('Enable browser builds on this Studio host.',409);
    const {data}=await formData(request,2048,['data']);
    let input;
    try{input=JSON.parse(data);}catch{throw new StudioError('Check your revision name.');}
    if(!input||Object.keys(input).length!==1||typeof input.label!=='string'||!input.label.isWellFormed()||/\p{Cc}/u.test(input.label))
      throw new StudioError('Give the revision a short name on one line.');
    const label=required(input.label,'Revision name',80);
    check();
    const saved=store.systems.open(p,id);
    const prior=store.systems.built(p,id);
    if(prior){
      const previous=store.revisionWebBuild(p,prior);
      if(previous.label!==label)throw new StudioError('This version already has a build. Reopen it from Build game.',409);
      await webBuilds.verify(previous.build);
      check();
      return reply(response,{id:prior});
    }
    const content=Buffer.from(await gameHTML(saved.rules));
    const revision=await webBuilds.assemble([{path:'index.html',content}],build=>{
      check();
      return store.systems.build(p,id,label,build);
    });
    return reply(response,{id:revision},201);
  }
  if(request.method==='GET'){
    if(kit==='compare'){
      const {version,rules,steps}=store.systems.open(p,id);
      return reply(response,{version,rules,steps});
    }
    if(kit==='kit')return downloadSystemsKit(response,store.systems.open(p,id),check);
    if(before)return reply(response,store.systems.history(p,Number(before)));
    const view=store.systems.view(p,id,from);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; worker-src 'self'");
    const {lead,jobs,goal,test}=workflows.get('systems');
    const follow={path:'/studio/projects/'+p+'/workspace',parent:view.crew?.id??null,request:randomUUID(),
      plan:{key:'systems',lead,jobs,goal,test}};
    return page(response,render({project,...view,canBuild:!!tools.webBuilds,follow,requestId:randomUUID()}));
  }
  if(request.method!=='POST'||id||before)throw new StudioError('Save a version from the Systems lab.',405);
  const {data}=await formData(request,128*1024,['data']);
  let payload;
  try{payload=JSON.parse(data);}catch{throw new StudioError('Check the rules and playthrough.');}
  check();
  const {id:saved}=store.systems.save(p,payload);
  return reply(response,{id:saved},201);
}
