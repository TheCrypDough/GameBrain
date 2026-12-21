import { measuredSet } from '../reconstruction/practice.mjs';
import { StudioError } from '../studio-fields.mjs';
import { lampCheck } from './lesson.mjs';
import { sourceCheck } from './span-store.mjs';

export function distancePage(tools,p,place,base,site,capture){
  const {store,query,response}=tools;
  const {rooms,reconstruction}=store.library.places;
  const data=sourceCheck(reconstruction,p,place,capture);
  const {report,options,digest,pinned}=data;
  const photos=new Map(rooms.sources(p,place).map(v=>[v.version,
    '/studio/library/assets/'+v.asset_id+'/versions/'+v.version+'/preview']));
  const urls=data.sources.map(v=>photos.get(v.version)??null);
  const history=store.spans.history(p,place,data.capture);
  const selected=query.get('check');
  const check=selected===null?null:store.spans.open(p,selected,data.capture);
  const record={capture:data.capture,digest,report,options,pinned};
  const state={record,urls,marked:measuredSet(data.sources),check:check?.value,example:lampCheck(data,urls)};
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; img-src 'self'; connect-src 'self'; style-src-attr 'none'");
  response.setHeader('Cache-Control','no-store');
  return tools.page(response,tools.spanPage({site,base,ready:!!tools.reconstructionWorker&&!!tools.libraryFiles,state,history,check}));
}

export async function saveDistance(tools,p,place,capture,json){
  const {store,request,formData}=tools;
  const {digest,measurement}=await formData(request,6000,['digest','measurement']);
  let input;
  try{input=JSON.parse(measurement);}catch{throw new StudioError('Check the distances and try again.');}
  tools.check();
  const {id,version}=store.spans.keep(p,place,capture,digest,input);
  return json({id,version});
}
