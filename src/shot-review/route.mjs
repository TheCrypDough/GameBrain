import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';

const uuid='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const shotRoute=new RegExp(`^/studio/projects/(${uuid})/content/recordings/(${uuid})/shots(?:/(${uuid})(?:/(direct|copy|table|frames))?)?$`);
const rootKeys=['stamp','id','from','to','mode','marks'];

export function shotTable(scan){
  const {from,to,fps,rows,limited}=scan.report;
  return {type:'gamebrain.source-shots',version:1,fps,from,to,exclusiveEnd:true,limited,source:'Primary',
    shots:rows.map(({from,to,motion,confidence,basis,join,palette,luma,saturation})=>
      ({from,to,motion,confidence,basis,join,palette,luma,saturation}))};
}


async function inspect(tools,job){
  const {recordingEditor,response,check}=tools;
  if(!recordingEditor?.shots)throw new StudioError('Enable local FFmpeg on the Studio host first.',409);
  const stop=new AbortController();
  const cancel=()=>stop.abort();
  response.once('close',cancel);
  const current=()=>{
    check();
    if(response.destroyed||stop.signal.aborted)throw new StudioError('Review stopped.',409);
  };
  try{
    current();
    const report=await recordingEditor.shots({...job,signal:stop.signal,check:current});
    current();
    return report;
  }finally{response.off('close',cancel)}
}

export async function serveShotReview([,p,edit,id,action],tools){
  const {store,libraryFiles,request,response,query,formData,redirect,page,render,recordingEditor,check}=tools;
  if(query.size)throw new StudioError('Open a single shot review.');
  const project=store.project(p),edits=store.library.edits,shots=edits.shots;
  const base='/studio/projects/'+p+'/content/recordings/'+edit+'/shots';
  if(request.method==='GET'&&!action){
    const saved=edits.open(p,edit);
    const current=Object.values(saved.sources).every(f=>f.pinned);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; media-src 'self'; connect-src 'self'");
    return page(response,render({project,saved,base,current,enabled:!!recordingEditor?.shots,
      plan:!!shots.sourcePlan(p,saved),history:shots.history(p,edit),item:id?shots.find(p,edit,id):null,
      next:randomUUID()}));
  }
  if(request.method!=='POST')throw new StudioError('Use the shot review controls.',405);
  if(!id){
    const data=await formData(request,4096,rootKeys);
    check();
    if(!recordingEditor?.shots)throw new StudioError('Enable local FFmpeg on the Studio host first.',409);
    const prepared=shots.prepare(p,edit,data);
    if(!prepared.existing){
      const report=await inspect(tools,{prepared});
      shots.save(p,edit,data,report);
    }
    return redirect(response,base+'/'+prepared.id);
  }
  if(action==='direct'){
    const fields=await formData(request,8200,['stamp','id','prior','frame','camera','transition','note']);
    check();
    const item=shots.direct(p,edit,id,fields);
    return redirect(response,base+'/'+id+'#frame-'+item.frame);
  }
  if(action==='frames'){
    const data=await formData(request,500,['stamp','frame','side','count']);
    check();
    const job=shots.comparison(p,edit,id,data);
    const bytes=await inspect(tools,job);
    shots.active(p,edit,id,data.stamp);
    response.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes.length,
      'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});
    return response.end(bytes);
  }
  if(action==='copy'){
    const fields=await formData(request,640,['stamp','id','frame','side','count','review']);
    check();
    const {saved}=shots.active(p,edit,id,fields.stamp);
    if(!libraryFiles)throw new StudioError('Open a Studio with the pinned sources.',409);
    for(const file of Object.values(saved.sources))await libraryFiles.verify(file);
    check();
    const copy=shots.duplicate(p,edit,id,fields);
    return redirect(response,'/studio/projects/'+p+'/content/recordings/'+copy.id+'#print');
  }
  if(action==='table'){
    const {stamp}=await formData(request,180,['stamp']);
    check();
    const {scan}=shots.active(p,edit,id,stamp);
    return response.writeHead(200,{'Content-Type':'application/json',
      'Content-Disposition':'attachment; filename="source-shots.json"'}).end(JSON.stringify(shotTable(scan),null,2));
  }
  throw new StudioError('Use the shot review controls.',405);
}
