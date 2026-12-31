import { mkdtemp,rm,readFile,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Worker } from 'node:worker_threads';
import { stageThreeFiles } from '../environment-three.mjs';
import { portableWorld } from '../portable-world.mjs';
import { StudioError } from '../studio-fields.mjs';
import { exportPlan } from './transfer.mjs';

const sources=['geometry','navigation','daylight','surface','mesh','shell','furnish','world','visit-view','visit-input','visit-plan','visit-preview'];
const modules=[...sources.map(k=>[k+'.mjs',k+'.mjs']),['visit-player.mjs','scene.mjs'],['visit.css','player.css'],
  ['visit.html','index.html'],['../splats/renderer.mjs','renderer.mjs'],['../portable-data.mjs','portable-data.mjs']];
const failed=()=>new StudioError('Could not prepare the walkthrough. Check free space and Studio dependencies.',409);

async function inputs(data,transferList){
  const worker=new Worker(new URL('./visit-worker.mjs',import.meta.url),
    {workerData:data,transferList,env:{},execArgv:[]});
  let timer;
  try{
    return await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(failed()),30000);
      worker.once('message',resolve);
      worker.once('error',()=>reject(failed()));
      worker.once('exit',()=>reject(failed()));
    });
  }finally{
    clearTimeout(timer);
    await worker.terminate();
  }
}

// A playable page and a recorded camera pass share the same display data.
export async function visitFiles({plan,settings,scan,pin,raw:paired,credit,libraryFiles}){
  const {time,quality,coast,label}=settings;
  if(typeof label!=='string'||label.length>64||/[\x00-\x1f\x7f]/u.test(label))
    throw new StudioError('Give this walkthrough a title in up to 64 characters.');
  const data={plan:exportPlan(plan),time,quality,coast:coast===true,label:label.trim()||'Walkthrough'};
  const transfer=[];
  if(paired){
    if(pin||!scan?.kept||!credit||paired.length>64*1024*1024)throw failed();
    const raw=new Uint8Array(paired);
    Object.assign(data,{raw,scan,credit});
    transfer.push(raw.buffer);
  }else if(pin){
    if(!scan||!credit||pin.size>64*1024*1024||pin.sha256!==scan.sha256)throw failed();
    const raw=new Uint8Array(pin.size);
    let offset=0;
    for await(const chunk of libraryFiles.archiveChunks(pin)){raw.set(chunk,offset);offset+=chunk.length;}
    if(offset!==pin.size)throw failed();
    Object.assign(data,{raw,scan,credit});
    transfer.push(raw.buffer);
  }
  return inputs(data,transfer);
}

// One offline page. Never bundle the Studio database, URL or PLY.
export async function packageVisit(options){
  const scratch=await mkdtemp(join(tmpdir(),'gb-visit-'));
  try{
    const paths=[];
    await stageThreeFiles(scratch,modules.map(([file,name])=>[new URL(file,import.meta.url),name]),paths);
    const payloads=await visitFiles(options);
    for(const [name,bytes] of Object.entries(payloads))
      await writeFile(join(scratch,name),bytes,{flag:'wx',mode:0o600});
    const output=await portableWorld({directory:scratch,scratch,files:Object.keys(payloads),modules:paths});
    return await readFile(join(output,'index.html'));
  }finally{await rm(scratch,{recursive:true,force:true,maxRetries:4});}
}
