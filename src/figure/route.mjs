import {suggestedPasses,suggestConnections} from '../workspace/connections/suggest.mjs';
import {auditionRoute} from './audition.mjs';
import {workflows} from '../workspace/workflows.mjs';
import {poseBaseline,poseBrief,poseTarget,canDirect} from './pose-focus.mjs';
import {StudioError} from '../studio-fields.mjs';
import {downloadActorKit} from './game-kit.mjs';
import {renderGlb} from '../cast/glb-worker.mjs';

// Serialize the relatively expensive binary export on a personal Studio
// host. Viewing, saving, and retrieving settings never need the worker.
let exporting=false;
async function download(response,take,check,format){
  const {data}=take,game=!!format;
  if(exporting)throw new StudioError('Another actor is exporting. Try again shortly.',409);
  exporting=true;
  try{
    const bytes=await renderGlb({figure:data,game});
    check();
    if(format==='moves.zip')return await downloadActorKit(response,take,bytes,check);
    response.setHeader('Content-Type','model/gltf-binary');
    response.setHeader('Content-Disposition','attachment; filename="gamebrain-'+(game?'moves':data.motion)+'.glb"');
    response.setHeader('Content-Length',bytes.length);
    return response.end(bytes);
  }finally{exporting=false;}
}

export async function serveGame([,p,id,model],{request,response,store,query,page,render,check}){
  if(request.method!=='GET')throw new StudioError('Open a saved game performance.',405);
  if(query.size)throw new StudioError('Choose a saved actor.');
  const project=store.project(p),take=store.actors.open(p,id);
  if(model)return download(response,take,check,model);
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; connect-src 'self'");
  return page(response,render({project,take}));
}

export async function serveFigure([,p,id,model,before],tools){
  const {request,response,store,query,page,render,reply,formData,check}=tools;
  const project=store.project(p);
  if(model==='audition')return auditionRoute(p,id,{...tools,project});
  const design=query.get('design'),workflow=query.get('from'),fittedFrom=query.get('fit');
  if(query.size&&(request.method!=='GET'||id||before||query.size!==Number(design!==null)+Number(workflow!==null)+Number(fittedFrom!==null))){
    throw new StudioError('Open a performance from your project.');
  }

  if(model==='pose-brief'){
    if(request.method!=='POST')throw new StudioError('Prepare a pose from a saved take.',405);
    const {data}=await formData(request,8192,['data']);
    let body;
    try{body=JSON.parse(data);}catch{}
    const face=body?.crew==='facekey';
    if(!body||Object.keys(body).length!==(face?5:4)||typeof body.question!=='string'||!body.question.trim()||
      !body.question.isWellFormed()||body.question.length>420)throw new StudioError('Describe the pose you want to try.');
    const actor=store.actors.open(p,id);
    let target;
    try{target=poseTarget(actor.data,body.frame);}catch{throw new StudioError('Choose a frame in this take.');}
    const baseline=poseBaseline(actor.data,target);
    if(body.baseline!==baseline||!canDirect(actor.data,target))
      throw new StudioError('Check this saved frame. Select an existing key when all twelve are in use.');
    const brief=poseBrief(baseline,body.question);
    if(brief.length>420)throw new StudioError('Shorten the direction to fit your frame settings.');
    const passes=suggestedPasses(suggestConnections(workflows.get(face?'facekey':'posecrew')));
    check();
    const work=store.workflows.planPose(p,body.request,brief,id,body.frame,passes,face);
    return reply(response,{id:work.id,request:body.request},201);
  }
  if(request.method==='GET'){
    if(before)return reply(response,store.actors.page(p,Number(before)));
    if(model)return download(response,store.actors.open(p,id),check);
    const view=store.actors.view(p,id,design,workflow,fittedFrom);
    if(view.saved)view.destinations=store.production.cast.destinations(p,view.crew?.auditionPiece);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; img-src 'self' blob:");
    return page(response,render({project,view}));
  }
  if(request.method!=='POST'||id||before)throw new StudioError('Use Performance Studio to save a take.',405);
  const {data}=await formData(request,24576,['data']);
  let body;
  try{body=JSON.parse(data);}catch{throw new StudioError('Check the performance settings.');}
  check();
  const saved=store.actors.save(p,body);
  return reply(response,{id:saved.id,version:saved.version},201);
}
