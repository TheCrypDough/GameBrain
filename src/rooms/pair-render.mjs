import { Worker } from 'node:worker_threads';
import { StudioError } from '../studio-fields.mjs';
import { fileLimit } from '../splats/input.mjs';
import { placement } from './transfer.mjs';

const failed=()=>new StudioError('Could not combine the two models. Check both pins, floor matches and sides of the doorway.',409);

const tasks={
  angles:new URL('../survey/angle-worker.mjs',import.meta.url),
  join:new URL('./pair-worker.mjs',import.meta.url)
};

export async function runModels(task,pins,libraryFiles,options,check){
  const fault=task==='angles'?()=>new StudioError('Could not compare the photo angles. Check the models and try again.',409):failed;
  const raw=[];
  for(const pin of pins){
    if(!Number.isSafeInteger(pin.size)||pin.size<1||pin.size>fileLimit)throw fault();
    check();
    const data=new Uint8Array(pin.size);
    let at=0;
    for await(const v of libraryFiles.archiveChunks(pin)){data.set(v,at);at+=v.length;}
    if(at!==pin.size)throw fault();
    raw.push(data);
  }
  check();
  const worker=new Worker(tasks[task],{
    workerData:{...options,raw},transferList:raw.map(v=>v.buffer),env:{},execArgv:[],
  });
  let timer;
  try{
    const result=await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(fault()),30000);
      worker.once('message',resolve);
      worker.once('error',()=>reject(fault()));
      worker.once('exit',()=>reject(fault()));
    });
    check();
    return result;
  }finally{
    clearTimeout(timer);
    await worker.terminate();
  }
}

export async function renderPair({frames,pins,cut},libraryFiles,preview,check){
  const result=await runModels('join',pins,libraryFiles,{frames,cut,preview},check);
  if(preview)return result;
  const {count,sha256,kept}=result;
  const origin=placement({origin:[0,0,0],rows:[[1,0,0],[0,1,0],[0,0,1]],scale:1,metric:true});
  return {scan:{...origin,count,sha256,kept},raw:Buffer.from(result.raw.buffer)};
}

export function sendPreview(response,{points,color,degree,count,kept}){
  response.writeHead(200,{'Content-Type':'application/octet-stream',
    'Content-Length':points.byteLength+(color?.byteLength??0),'Cache-Control':'no-store',
    'X-Count':String(count),'X-Directional':degree?'yes':'no','X-Harmonics':String(degree),
    'X-First-Count':String(kept[0])});
  if(color)response.write(Buffer.from(points.buffer));
  response.end(Buffer.from((color??points).buffer));
}
