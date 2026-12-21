import { StudioError } from '../studio-fields.mjs';
import { distancePage,saveDistance } from '../survey/span-route.mjs';
import { openFloor,saveFloor } from '../survey/route.mjs';
import { markerInputs,readTargets } from '../survey/targets.mjs';
import { upload } from '../places/files.mjs';
import { ReconstructionError,setupHelp } from './worker.mjs';

const uid='[a-f0-9-]{36}';
export const reconstructionRoute=new RegExp(`^/studio/projects/(${uid})/places/(${uid})/reconstruct(?:/(upload|check|${uid})(?:/(train|cameras[.]json|floor|basis[.]json|measure|locate|targets))?)?$`);
const wrong=()=>new StudioError('Choose a reconstruction action.',405);
const unavailable=()=>new StudioError('The private photo could not be read. Reopen the set and check the Library.',409);

async function read(files,pin,check){
  check();
  const data=Buffer.alloc(pin.size);
  let offset=0;
  for await(const chunk of files.archiveChunks(pin)){
    if(offset+chunk.length>data.length)throw unavailable();
    data.set(chunk,offset);
    offset+=chunk.length;
  }
  if(offset!==data.length)throw unavailable();
  check();
  return data;
}

async function processSet(tools,p,place,capture,book,action){
  const locate=action==='locate',markers=action==='targets';
  const {request,response,formData,libraryFiles:files,reconstructionWorker:run}=tools;
  if(!run)throw new StudioError(setupHelp,409);
  let fields;
  if(markers)fields=await formData(request,1024,['digest'],['cleared']);
  else if(locate)fields=await formData(request,2048,['digest','photo','revision'],['cleared']);
  else if(capture)fields={...await formData(request,2048,['digest','kind'],['cleared']),parent:capture};
  else fields={...await formData(request,16000,['order','fov','baseline'],['cleared']),kind:'coverage'};
  if(capture&&fields.kind==='coverage')throw wrong();
  const controller=new AbortController();
  const abort=()=>controller.abort();
  function check(){
    if(controller.signal.aborted||response.destroyed)throw new StudioError('Stopped reconstruction.',409);
    tools.check();
  }
  check();
  const views=tools.store.viewChecks;
  const scan=()=>markerInputs(tools.store.library.places,p,place,capture,fields);
  const task=markers?scan():locate?views.inputs(p,place,capture,fields):book.inputs(p,place,fields);
  if(task.prior)return locate?task.prior.id:task.prior.capture;
  response.once('close',abort);
  try{
    const {pins,fingerprint}=task;
    const origin=task.source??task.origin;
    const kind=markers||locate?action:task.kind,options=origin?.options??task.options;
    const image=i=>read(files,pins[i],check);
    const points=origin&&!markers?await read(files,origin.pin,check):null;
    let result;
    try{result=await run({kind,options,image,report:origin?.report,points,signal:controller.signal});}
    catch(e){
      if(e instanceof StudioError)throw e;
      throw new StudioError(e instanceof ReconstructionError?e.message:
        'This workstation could not verify the result. Check the local installation and try a smaller set.',422);
    }
    check();
    if(markers)return readTargets(scan().source.report,result?.targets);
    if(locate)return views.keep(p,place,capture,fields,task,points,result?.location).id;
    const prepared=book.result(task,result);
    const [saved]=await files.retainGeneratedSet([{filename:'reconstruction.ply',bytes:result.ply}],([snapshot])=>{
      check();
      return book.keep(p,place,fields,fingerprint,prepared,snapshot);
    });
    return saved.versionId;
  }finally{
    response.off('close',abort);
  }
}

export async function serveReconstruction([,p,id,key,op],tools){
  const {store,request,response,render,libraryFiles,page}=tools;
  const project=store.project(p);
  const {places}=store.library,book=places.reconstruction;
  const site=places.open(p,id);
  const base='/studio/projects/'+p+'/places/'+id;
  const path=base+'/reconstruct';
  const capture=key==='upload'||key==='check'?null:key;
  const json=(value,status=200)=>{
    const data=Buffer.from(JSON.stringify(value));
    response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Content-Length':data.length,
      'Cache-Control':'no-store'}).end(data);
  };
  if(request.method==='POST'){
    try{
      if(!libraryFiles)throw new StudioError('Enable private Library storage on this host.',409);
      if(capture&&op==='targets')return json(await processSet(tools,p,id,capture,book,op));
      if(capture&&op==='locate')return json({id:await processSet(tools,p,id,capture,book,op)});
      if(capture&&op==='measure')return await saveDistance(tools,p,id,capture,json);
      if(capture&&op==='floor')return await saveFloor(tools,p,id,base,capture,json);
      if(key==='upload'&&!op){
        const saved=await upload(tools,p,id,true);
        return json({versions:saved.map(v=>v.versionId)});
      }
      if(!(key==='check'&&!op||capture&&op==='train'))throw wrong();
      const saved=await processSet(tools,p,id,capture,book);
      return json({capture:saved});
    }catch(e){
      if(response.destroyed)return;
      if(!(e instanceof StudioError))throw e;
      return json({error:e.message},e.status);
    }
  }
  if(request.method!=='GET'||key&&!capture||op==='train'||op==='locate')throw wrong();
  const record=capture?book.get(p,id,capture):null;
  if(record&&op==='measure')return distancePage(tools,p,id,base,site,capture);
  if(record&&(op==='floor'||op==='basis.json'))return openFloor(tools,p,id,base,site,record,json,op);
  if(op==='cameras.json'&&record){
    const {report,options,sources,view,pin,kind,training}=record;
    response.setHeader('Content-Disposition','attachment; filename="recovered-cameras.json"');
    return json({format:'GameBrain recovered cameras 1',kind,training,sha256:pin.sha256,
      note:'Private. Contains source terms. Review the rights before sharing. Unobserved detail requires additional views.',
      axes:'PLY space X right, Y estimated up, Z back. Arbitrary origin. No geographic registration or floor measurement.',
      units:options.baseline===null?'Arbitrary preview scale':'Metres from one supplied straight camera baseline',
      camera:'OpenCV world-to-camera WXYZ quaternion and translation. Horizontal degrees. Zero-based photo indices.',
      options,sources,report,view});
  }
  if(op)throw wrong();
  const resume=!record&&tools.query.get('resume');
  const previous=resume?book.get(p,id,resume):null;
  const extra=tools.query.get('extra');
  const selected=record&&extra!==null?store.viewChecks.open(p,extra,record.parent||record.capture):null;
  const pictures=places.pictures(p,id).reverse();
  const source=record?.pinned?store.captures.source(p,capture):null;
  const canVisit=!!record?.training&&!!source&&book.get(p,id,record.parent).pinned;
  const floor=canVisit?places.rooms.latest(p,id):null;
  const matchedFloor=floor&&floor.plan.anchor?.digest===record.digest?{id:floor.id,revision:floor.revision}:null;
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; img-src 'self'; connect-src 'self'; style-src-attr 'none'");
  return page(response,render({project,site,base,path,record,previous,pictures,source,selected,matchedFloor,canVisit,choice:tools.query.get('choice'),
    viewChecks:record?store.viewChecks.history(p,id,capture):[],
    checks:record?store.spans.history(p,id,capture):[],history:book.list(p,id),
    ready:!!tools.reconstructionWorker,storage:!!libraryFiles}));
}
