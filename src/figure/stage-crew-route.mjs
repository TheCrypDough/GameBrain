import {stageAudio} from './stage-audio.mjs';
import {StudioError} from '../studio-fields.mjs';

export async function serveStageCrew([,p,take,scene,workflow],tools){
  const {request,response,store,query,formData,page,render,reply,check}=tools;
  const project=store.project(p),crew=store.stageDirection;
  if(query.size)throw new StudioError('Open this crew from the original scene.');
  if(request.method==='GET'&&workflow){
    const view=crew.open(p,take,scene,workflow);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self' blob:; img-src blob:");
    return page(response,render({project,...view}));
  }
  if(request.method!=='POST')throw new StudioError('Use the film crew controls.',405);
  const {data}=await formData(request,4096,['data']);
  let body;
  try{body=JSON.parse(data);}catch{throw new StudioError('Check the shot and the team.');}
  let stats;
  if(!workflow&&body?.team==='dubbing'){
    const target=store.filmStage.open(p,take,scene);
    if(target.plan.sound)stats=await stageAudio(store.filmStage,p,tools.libraryFiles,target.plan.sound);
  }
  check();
  if(response.destroyed)throw new StudioError('The film stage disconnected.',409);
  return reply(response,{id:workflow?crew.apply(p,take,scene,workflow,body):crew.prepare(p,take,scene,body,stats)},201);
}
