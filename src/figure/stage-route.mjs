import {loadStageModel} from './stage-glb.mjs';
import {artwork} from '../motion/artwork.mjs';
import {StudioError} from '../studio-fields.mjs';
import {finishCameraMovie} from './shot-route.mjs';
import {coverage} from './stage.mjs';

export async function serveFilmStage([,p,take,id],tools){
  const {request,response,store,query,formData,page,render,reply,filmPrinter,libraryFiles,check}=tools;
  const project=store.project(p),shots=store.filmStage;
  const record=id?shots.open(p,take,id):null;
  const lead=record?.cast[0]??shots.performer(p,take);
  if(request.method==='GET'){
    if(query.size===1&&!id){
      if(query.has('model')){
        const item=await loadStageModel(shots,p,libraryFiles,query.get('model'));
        check();
        response.setHeader('Content-Type','model/gltf-binary');
        response.setHeader('Content-Disposition','attachment; filename="stage.glb"');
        return response.end(item.bytes);
      }
      if(query.has('history'))return reply(response,shots.history(p,take,Number(query.get('history'))));
      if(query.has('cast'))return reply(response,store.actors.page(p,Number(query.get('cast'))));
      if(query.has('performer'))return reply(response,shots.performer(p,query.get('performer')));
    }
    if(query.size)throw new StudioError('Open a scene from the original performance.');
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self' blob:; img-src blob:; media-src 'self'");
    return page(response,render({project,lead,record,plan:record?.plan??coverage(false,lead.data.light),
      models:libraryFiles?shots.models(p):[],
      plates:libraryFiles?store.motion.images(p).map(({id,title,label})=>({id,title,label})):[],
      look:store.looks.current(p),roles:store.actors.page(p),history:shots.history(p,take),
      assignments:id?store.stageDirection.recent(p,take,id):[],chosen:id?store.stageDirection.chosen(p,take,id):null,
      printing:!!(filmPrinter?.ready&&filmPrinter.stage&&libraryFiles),
      film:id&&libraryFiles?shots.find(p,take,id):null}));
  }
  if(request.method!=='POST'||query.size)throw new StudioError('Use the scene controls on the film stage.',405);
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The stage has disconnected.',409);
  }
  if(!id){
    const {data}=await formData(request,12288,['data']);
    let body;
    try{body=JSON.parse(data);}catch{throw new StudioError('Check the scene and its shots.');}
    if(body?.plan?.piece)await loadStageModel(shots,p,libraryFiles,body.plan.piece.version,body.plan.piece.motion);
    if(body?.plan?.plate)await artwork(store.motion,p,libraryFiles,body.plan.plate.version);
    current();
    return reply(response,{id:shots.save(p,take,body)},201);
  }
  return finishCameraMovie(tools,{p,take,id,current,shots,record,stage:true});
}
