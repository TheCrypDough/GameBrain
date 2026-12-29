import {StudioError} from '../studio-fields.mjs';
import {pack,unpack,maxFile} from '../light-table/file.mjs';
import {sourcePictures} from '../light-table/stock.mjs';
import {packShot,readShot,maxShot} from './art-model.mjs';
import {shotInfo} from './shot-store.mjs';

const busy=new WeakSet();
const invalid=()=>new StudioError('Send one complete editable Motion shot.');
async function accept(request,key,check){
  const length=Number(request.headers['content-length']);
  const header=request.headers['x-gamebrain-shot'];
  if(request.headers['content-type']!=='application/octet-stream'||!Number.isSafeInteger(length)||
    length<1||length>maxShot||!header||header.length>1800)throw invalid();
  let fields;
  try{fields=JSON.parse(decodeURIComponent(header));}catch{throw invalid();}
  if(!fields||Object.keys(fields).sort().join(' ')!=='id name')throw invalid();
  const info=shotInfo(fields),chunks=[];
  let size=0;
  for await(const chunk of request.iterator({destroyOnReturn:false})){
    size+=chunk.length;
    if(size>length)throw invalid();
    chunks.push(chunk);
  }
  check();
  if(size!==length)throw invalid();
  try{
    const {settings,tracks,alternate,plan,pictures}=await readShot(new Blob(chunks),key);
    chunks.length=0;
    const stock=await sourcePictures(pack({plan,pictures}),check);
    return {info,data:{settings,tracks,alternate,stock}};
  }catch(error){
    if(error instanceof StudioError)throw error;
    throw invalid();
  }
}

async function restore(record,key,files,check){
  const {settings,alternate,tracks,plan,version}=record;
  const fail=()=>new StudioError('Check the saved artwork and timing for this shot.',409);
  if(!version||version.size>maxFile)throw fail();
  const chunks=[];
  for await(const bytes of files.archiveChunks(version)){
    check();
    chunks.push(bytes);
  }
  try{
    const {pictures}=await unpack(new Blob(chunks));
    const art={tracks:new Map(),fit:plan.fit};
    let next=0;
    for(const [track,count] of tracks){
      const items=plan.rows.slice(next,next+count);
      if(count!==items.length)throw fail();
      next+=count;
      art.tracks.set(track,items.map(({source,x,y,zoom})=>({picture:pictures[source],x,y,zoom})));
    }
    if(next!==plan.rows.length||tracks.length!==art.tracks.size)throw fail();
    return Buffer.from(await packShot(key,settings,art,alternate).arrayBuffer());
  }catch{throw fail();}
}

export async function serveShot(p,workflow,tools){
  const {request,response,store,query,libraryFiles,reply}=tools;
  const {motionShots:shots}=store;
  const action=query.get('shot'),get=request.method==='GET';
  const check=()=>{
    tools.check();
    if(response.destroyed||request.aborted)throw new StudioError('The Motion editor disconnected.',409);
  };
  check();
  if(!libraryFiles)throw new StudioError('Enable the Library before saving project shots.',409);
  const key=shots.style(p,workflow);
  response.setHeader('Cache-Control','private, no-store');
  if(get&&action==='list'){
    const before=query.get('before');
    if(query.size!==1+Number(before!==null)||before!==null&&!/^[1-9]\d{0,15}$/u.test(before))throw invalid();
    return reply(response,{items:shots.list(p,key,before===null?undefined:Number(before))},200);
  }
  if(query.size!==1||!get&&!(request.method==='POST'&&action==='save'))throw invalid();
  if(busy.has(store))throw new StudioError('Another editable shot is opening or saving. Try again shortly.',409);
  busy.add(store);
  try{
    if(get){
      const bytes=await restore(shots.open(p,key,action),key,libraryFiles,check);
      check();
      return response.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes.length,
        'Content-Disposition':'attachment; filename="motion.gbshot"'}).end(bytes);
    }
    const {info,data}=await accept(request,key,check);
    const existing=shots.source(p,data.stock.sha256);
    if(existing){
      await libraryFiles.verify(existing);
      check();
      shots.save(p,workflow,key,info,data);
    }else{
      await libraryFiles.retainGeneratedSet([{filename:'pictures.gbframes',bytes:data.stock.bytes}],([file])=>{
        check();
        return [shots.save(p,workflow,key,info,data,file)];
      });
    }
    return reply(response,{id:info.id},201);
  }finally{busy.delete(store);}
}
