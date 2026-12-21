import { Worker } from 'node:worker_threads';
import { StudioError } from '../studio-fields.mjs';
import { fileLimit } from '../splats/input.mjs';
import { placement } from './transfer.mjs';

const failed=()=>new StudioError('Could not combine the two models. Check both pins, floor matches and sides of the doorway.',409);

export async function renderPair({frames,pins,cut},libraryFiles,preview,check){
  const raw=[];
  for(const pin of pins){
    if(!Number.isSafeInteger(pin.size)||pin.size<1||pin.size>fileLimit)throw failed();
    check();
    const data=new Uint8Array(pin.size);
    let at=0;
    for await(const v of libraryFiles.archiveChunks(pin)){data.set(v,at);at+=v.length;}
    if(at!==pin.size)throw failed();
    raw.push(data);
  }
  check();
  const worker=new Worker(new URL('./pair-worker.mjs',import.meta.url),{
    workerData:{frames,cut,raw,preview},transferList:raw.map(v=>v.buffer),env:{},execArgv:[],
  });
  let timer;
  try{
    const result=await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(failed()),30000);
      worker.once('message',resolve);
      worker.once('error',()=>reject(failed()));
      worker.once('exit',()=>reject(failed()));
    });
    check();
    if(preview)return result;
    const {count,sha256,kept}=result;
    const origin=placement({origin:[0,0,0],rows:[[1,0,0],[0,1,0],[0,0,1]],scale:1,metric:true});
    return {scan:{...origin,count,sha256,kept},raw:Buffer.from(result.raw.buffer)};
  }finally{
    clearTimeout(timer);
    await worker.terminate();
  }
}

export function sendPreview(response,{points,color,degree,count,kept}){
  response.writeHead(200,{'Content-Type':'application/octet-stream',
    'Content-Length':points.byteLength+(color?.byteLength??0),'Cache-Control':'no-store',
    'X-Count':String(count),'X-Directional':degree?'yes':'no','X-Harmonics':String(degree),
    'X-First-Count':String(kept[0])});
  if(color)response.write(Buffer.from(points.buffer));
  response.end(Buffer.from((color??points).buffer));
}
