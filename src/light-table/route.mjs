import {checkPace} from './held-pace.mjs';
import {StudioError} from '../studio-fields.mjs';
import {maxFile} from './file.mjs';
import {sourcePictures,restoreTake} from './stock.mjs';
import {fromCrew} from './crew.mjs';
import {baseline,observation,movementBrief,movementLimit} from './reading.mjs';
import {suggestedPasses,suggestConnections} from '../workspace/connections/suggest.mjs';
import {workflows} from '../workspace/workflows.mjs';
import {spriteFor} from '../levels/actor.mjs';
import {takeKey,cutouts} from '../levels/action-id.mjs';

const busy=new WeakSet();
const bad=()=>new StudioError('Send one complete Light table take.');
async function accept(request,check){
  if(request.headers['content-type']!=='application/octet-stream')throw bad();
  const length=Number(request.headers['content-length']);
  const meta=request.headers['x-gamebrain-take'];
  if(!Number.isInteger(length)||length<1||length>maxFile||!meta||meta.length>2500)throw bad();
  let info;
  try{info=JSON.parse(decodeURIComponent(meta))}catch{throw bad()}
  if(!info||typeof info!=='object'||Array.isArray(info)||Object.keys(info).some(k=>
    !['id','parent','workflow','mission','name'].includes(k)))throw bad();
  const chunks=[];
  let size=0;
  for await(const chunk of request.iterator({destroyOnReturn:false})){
    size+=chunk.length;
    if(size>length)throw bad();
    chunks.push(chunk);
  }
  check();
  if(size!==length)throw bad();
  return {info,data:await sourcePictures(new Blob(chunks),check)};
}

export async function serveLightTable([,p,save,id,action],tools){
  const {store,libraryFiles,request,response,query,formData,page,render,filmPrinter}=tools;
  const project=store.project(p),takes=store.lightTakes;
  const get=request.method==='GET';
  const json=data=>response.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(data));
  function check(){
    tools.check();
    if(response.destroyed||request.aborted)throw new StudioError('The Light table disconnected.',409);
  }
  if(action==='sprite'){
    const key=query.get('key');
    const pose=query.get('pose');
    if(!get||query.size!==(pose===null?1:2)||!Object.hasOwn(cutouts,key)||
      pose!==null&&!/^([1-9]|[1-3][0-9]|4[0-8])$/u.test(pose))throw new StudioError('Choose a player background and a valid step.');
    const actor=await spriteFor(store,p,takeKey(id,key,Number(pose)),libraryFiles);
    check();return json(actor);
  }
  if(query.size&&(!get||action||save||query.size!==1||!query.has('from')))
    throw new StudioError('Choose one miniature assignment.');
  if(get&&!action&&!save){
    const saved=id?takes.open(p,id):null;
    const from=query.has('from')?query.get('from'):saved?.workflow;
    const crew=from!=null?fromCrew(store,p,from):null;
    const history=id?takes.list(p,saved.family):[],recent=takes.list(p);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; media-src 'self'");
    return page(response,render({project,crew,saved,history,recent,canKeep:!!libraryFiles,canPrint:!!filmPrinter?.ready}));
  }
  if(!libraryFiles)throw new StudioError('Enable the Library on this Studio host.',409);
  const record=id?takes.open(p,id):null;
  if((get&&action==='source')||(request.method==='POST'&&save)){
    if(busy.has(store))throw new StudioError('Another picture set is opening or saving. Try again in a moment.',409);
    busy.add(store);
    try{
      if(get){
        const {bytes}=await restoreTake(libraryFiles,record,check);
        return response.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes.length,
          'Content-Disposition':'attachment; filename="take.gbframes"'}).end(bytes);
      }
      const {info,data}=await accept(request,check);
      const current=takes.source(p,data.sha256);
      if(current){
        await libraryFiles.verify(current);check();
        takes.save(p,info,data);
      }else{
        await libraryFiles.retainGeneratedSet([{filename:'pictures.gbframes',bytes:data.bytes}],([copy])=>{
          check();return [takes.save(p,info,data,copy)];
        });
      }
      return json({id:info.id});
    }finally{busy.delete(store)}
  }
  if(action==='brief'&&request.method==='POST'&&record){
    const fields=await formData(request,8*1024,['request','question','timing','reading','purpose'],['step','hold']);
    let timing,pace;
    try{
      if('step' in fields||'hold' in fields){
        if(!/^[1-9]\d?$/u.test(fields.step)||!/^[1-9]\d{0,2}$/u.test(fields.hold))throw new Error();
        pace=checkPace({fps:record.fps,count:record.poses,step:Number(fields.step),hold:Number(fields.hold)});
      }
      timing=baseline(record.fps,record.plan.rows.map(r=>r.hold),fields.purpose,pace);
    }
    catch{throw new StudioError('Choose a timing review.');}
    if(record.poses<2||fields.timing!==timing||!fields.question?.trim())
      throw new StudioError('Review the exact saved timing and add your question.');
    let reading;
    try{reading=observation(fields.reading,record.poses);}
    catch{throw new StudioError('Check the optional motion reading.');}
    const brief=movementBrief(fields.question,timing,reading);
    if(brief.length>movementLimit)throw new StudioError('Shorten your question to fit the timing.');
    await libraryFiles.verify(record.version);check();
    const passes=suggestedPasses(suggestConnections(workflows.get('miniature')));
    const work=store.workflows.planMovement(p,fields.request,brief,id,passes,pace);
    return json({id:work.id});
  }
  if(request.method!=='POST'||!record||!['print','cut','pin'].includes(action))
    throw new StudioError('Open a Light table take first.',405);
  const fields=await formData(request,80,['id']);
  if(fields.id!==id)throw new StudioError('Check this saved version.',409);
  check();
  const movie=record.movie;
  if(movie){
    await libraryFiles.verify(movie);check();
    if(action==='pin')store.library.pin(p,movie.asset,movie.id);
    if(action==='cut')store.content.fromLightTable(p,id);
  }else{
    if(action!=='print')throw new StudioError('Print the saved take first.',409);
    if(!filmPrinter?.ready)throw new StudioError('Enable local movie rendering on this Studio host.',409);
    const {bytes,time}=await restoreTake(libraryFiles,record,check);
    await filmPrinter.lightTable({key:'take-'+id,record,bytes,time,check,
      save:(file,report)=>libraryFiles.retainGeneratedFiles([file],([copy])=>{
        check();
        return [takes.keep(p,id,copy,report)];
      })});
  }
  return json(takes.movie(p,id));
}
