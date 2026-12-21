import { floorRequest } from './entry.mjs';
import { measuredSet } from '../reconstruction/practice.mjs';
import { StudioError } from '../studio-fields.mjs';
import { lesson } from './lesson.mjs';
import { measure } from './draft.mjs';
import { inspection } from '../rooms/navigation.mjs';

function model(record){
  const {capture,digest,pinned,kind,report,view,options}=record;
  if(!pinned||!record.training)
    throw new StudioError('Pin a trained splat from this place to mark a floor.',409);
  return {capture,digest,pinned,kind,report,view:{selected:view.selected},options};
}

export function openFloor(tools,p,id,base,site,record,json,op){
  const {store,query,response}=tools;
  const data=model(record);
  if(op==='basis.json'){
    const {stamp}=store.captures.source(p,record.capture);
    return json({...data,points:'/studio/projects/'+p+'/splats/points?source='+record.capture+'&stamp='+stamp});
  }
  const {rooms}=store.library.places,current=rooms.latest(p,id);
  const paths=new Map(rooms.sources(p,id).map(v=>[v.version,
    '/studio/library/assets/'+v.asset_id+'/versions/'+v.version+'/preview']));
  const arrival=floorRequest(store,p,record,query.get('at'));
  const from=query.get('from');
  const anchor=from?rooms.latest(p,id,from).plan.anchor:null;
  if(from&&anchor?.digest!==record.digest)throw new StudioError('Open a plan made from this reconstruction.',409);
  const urls=record.sources.map(v=>paths.get(v.version)??null);
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; img-src 'self'; connect-src 'self'; style-src-attr 'none'");
  const previous=current?{parent:current.id,revision:current.revision}:{parent:'',revision:0};
  return tools.page(response,tools.surveyPage({site,base,ready:!!tools.reconstructionWorker&&!!tools.libraryFiles,state:{record:data,urls,anchor,arrival,marked:measuredSet(record.sources),example:anchor?null:lesson(record,urls),...previous}}));
}

export async function saveFloor(tools,p,id,base,capture,json){
  const {store,request,formData}=tools;
  const {parent,anchor,checked,at}=await formData(request,41000,['parent','anchor'],['checked','at']);
  if(checked!=='yes')throw new StudioError('Review the proposed boundary and scale before saving.');
  tools.check();
  const {rooms,reconstruction}=store.library.places;
  const original=reconstruction.get(p,id,capture);
  const record=model(original);
  const arrival=floorRequest(store,p,original,at);
  let plan;
  try{
    ({plan}=measure(record,JSON.parse(anchor)));
    const test=inspection(plan);
    if(test.issues.length||test.walkHit)throw new Error('An obstacle blocks the route. Adjust the traces or try a different boundary.');
  }catch(e){throw new StudioError(e instanceof SyntaxError?'Check the floor marks.':e.message);}
  const pins=new Set(rooms.sources(p,id).map(v=>v.version));
  const {pairs,edges=[],footprints=[]}=plan.anchor;
  const all=[...pairs,...edges,...footprints.map(v=>v.marks)].flat();
  if(all.some(m=>!pins.has(original.sources[m.index].version)))
    throw new StudioError('A marked photo is no longer pinned. Pin the original Library version and try again.',409);
  const {revision,id:key}=rooms.save(p,id,parent,JSON.stringify(plan));
  const resume=arrival?'?on='+key+'&at=a.'+arrival.key:'';
  return json({revision,key,url:base+'/layout'+resume+'#capture'});
}
