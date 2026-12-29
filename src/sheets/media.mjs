import {StudioError} from '../studio-fields.mjs';
import {sourcePictures,restoreTake} from '../light-table/stock.mjs';
import {decodeDesign,limit,layers} from './packet.mjs';
import {layerOrder} from './store.mjs';

const busy=new WeakSet();

async function receive(request,check){
  const bad=()=>new StudioError('Send a complete design sheet with its layers.');
  const length=Number(request.headers['content-length']);
  if(length>limit)throw new StudioError('Send fewer or smaller layers.',413);
  if(request.headers['content-type']!=='application/octet-stream'||!Number.isInteger(length)||length<6)throw bad();
  const chunks=[];
  let size=0;
  for await(const chunk of request.iterator({destroyOnReturn:false})){
    size+=chunk.length;
    if(size>length)throw bad();
    chunks.push(chunk);
  }
  if(size!==length)throw bad();
  check();
  try{
    const {meta,media}=await decodeDesign(new Blob(chunks));
    const order=layerOrder(meta);
    await layers(media,order);
    return {meta,data:await sourcePictures(media,check)};
  }catch(err){
    if(err instanceof StudioError)throw err;
    throw bad();
  }
}

export function identify({id,name,number,edition,family,parent,created}){
  return {id,name,number,edition,family,parent,created};
}

export async function transfer(p,id,tools){
  const {request,response,query,store,libraryFiles}=tools;
  if(request.method!==(id?'GET':'POST')||query.size)
    throw new StudioError('Open or save one design sheet.',405);
  if(!libraryFiles)throw new StudioError('Enable the project Library on this host.',409);
  function check(){
    tools.check();
    if(response.destroyed||request.aborted)throw new StudioError('Design sheets disconnected. Try again.',409);
  }
  if(busy.has(store))throw new StudioError('Another design is opening or saving. Try again in a moment.',409);
  busy.add(store);
  try{
    const sheets=store.designSheets;
    if(id){
      const record=sheets.open(p,id);
      const {bytes}=await restoreTake(libraryFiles,record,check);
      return response.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes.length,
        'Cross-Origin-Resource-Policy':'same-origin','Content-Disposition':'attachment; filename="layers.gbframes"'}).end(bytes);
    }
    const {meta,data}=await receive(request,check);
    const current=sheets.source(p,data.sha256);
    if(current){
      await libraryFiles.verify(current);check();
      sheets.save(p,meta,data);
    }else{
      await libraryFiles.retainGeneratedSet([{filename:'layers.gbframes',bytes:data.bytes}],([file])=>{
        check();return [sheets.save(p,meta,data,file)];
      });
    }
    return tools.reply(response,identify(sheets.open(p,meta.id)));
  }finally{busy.delete(store)}
}
