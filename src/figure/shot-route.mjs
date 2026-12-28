import {finishMovie} from '../film-print/movie-route.mjs';
import {stageAudio} from './stage-audio.mjs';
import {sceneModels} from './stage.mjs';
import {stageSources} from './stage-glb.mjs';
import {artwork} from '../motion/artwork.mjs';
import {StudioError} from '../studio-fields.mjs';
import {firstShot} from './shot.mjs';

export async function serveShot([,p,take,id,cursor],tools){
  const {request,response,store,query,formData,page,render,reply,filmPrinter,libraryFiles,check}=tools;
  const project=store.project(p),actor=store.actors.open(p,take),shots=store.actorShots;
  if(query.size)throw new StudioError('Open a shot from Performance Studio.');
  const record=id?shots.open(p,take,id):null;
  if(request.method==='GET'){
    if(cursor)return reply(response,shots.history(p,take,Number(cursor)));
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; media-src 'self'");
    return page(response,render({project,actor,record,shot:record?.shot??firstShot,history:shots.history(p,take),
      printing:!!(filmPrinter?.ready&&libraryFiles),film:id&&libraryFiles?shots.find(p,take,id):null}));
  }
  if(request.method!=='POST'||cursor)throw new StudioError('Use the shot controls in Performance Studio.',405);
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The shot preview has disconnected.',409);
  }
  if(!id){
    const {data}=await formData(request,4096,['data']);
    let body;
    try{body=JSON.parse(data);}catch{throw new StudioError('Check your camera settings.');}
    current();
    return reply(response,{id:shots.save(p,take,body).id},201);
  }
  return finishCameraMovie(tools,{p,take,id,current,shots,record});
}

export async function finishCameraMovie(tools,{p,take,id,current,shots,record,stage=false}){
  const {store,filmPrinter,libraryFiles}=tools;
  const kind=stage?'stage':'actor';
  return finishMovie(tools,{p,current,key:(stage?'film-stage-':'actor-')+id,
    find:()=>shots.find(p,take,id),
    keep:(copy,report)=>shots.keep(p,take,id,copy,report),
    cut:()=>stage?store.content.fromStage(p,id):store.content.fromActor(p,id),
    render:filmPrinter?.[kind]&&(job=>{
      const model=stage&&sceneModels(record.plan).length?()=>stageSources(shots,p,libraryFiles,record.plan):null;
      const sound=stage&&(record.plan.sound||record.plan.cues)?()=>stageAudio(shots,p,libraryFiles,record.plan.sound,record.frames,record.plan.balance,record.plan.cues):null;
      const photo=stage&&record.plan.plate?()=>artwork(store.motion,p,libraryFiles,record.plan.plate.version):null;
      return filmPrinter[kind]({...job,record,...(photo&&{photo}),...(model&&{model}),...(sound&&{sound})});
    })});
}
