import { StudioError } from '../studio-fields.mjs';
import { follow } from '../rooms/navigation.mjs';
import { runModels } from '../rooms/pair-render.mjs';
import { profiles } from './angles.mjs';
import { stale } from './angle-store.mjs';
import { fit } from './frame.mjs';

function source(places,p,key,anchor){
  if(anchor.pair)return places.rooms.pair(p,key,anchor);
  const record=places.reconstruction.get(p,key,anchor.capture);
  try{
    const frame=fit(record,anchor);
    const {origin,scale,rows,metric}=frame;
    return {pins:[record.pin],frames:[{origin,scale,rows,metric}],cameras:[profiles(record.report,frame)]};
  }catch{throw stale();}
}

// Only sample a saved revision. Clients may submit its ID and digest.
// Camera transforms and every cell of the survey come from the host.
export async function checkAngles({p,key,store,response,fields,check},files){
  const {source:id,digest}=fields;
  const places=store.library.places;
  function current(){
    check();
    const saved=places.rooms.latest(p,key);
    if(response.destroyed||!saved||saved.id!==id||saved.sha256!==digest)throw stale();
    const {anchor}=saved.plan;
    if(!anchor||saved.plan.stops.length<2)throw new StudioError('Align a trained model and add at least two camera marks.');
    return {model:source(places,p,key,anchor),path:follow(saved.plan)};
  }
  const {model,path}=current(),{pins,frames,cameras,cut}=model;
  function recheck(){
    const fresh=current().model.pins;
    if(fresh.length!==pins.length||pins.some((v,i)=>v.id!==fresh[i].id||v.sha256!==fresh[i].sha256))throw stale();
  }
  if(store.angles.exists(p,id))return store.angles.open(p,id,key).result;
  const result=await runModels('angles',pins,files,{path,frames,cameras,cut},recheck);
  for(const pin of pins)await files.verify(pin);
  recheck();
  return store.angles.keep(p,key,id,digest,result);
}
