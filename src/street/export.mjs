import { mkdir,mkdtemp,readFile,rm } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { StudioError } from '../studio-fields.mjs';
import { blenderSceneWriter } from '../blender-scene.mjs';
import { streamLibraryZip } from '../library-zip.mjs';
import { baseFiles } from './library.mjs';

const script=fileURLToPath(new URL('../blender/street.py',import.meta.url));
const changed=()=>new StudioError('The engine kit changed. Reopen the street and check its Library files.',409);

async function generate(take){
  const worker=new Worker(new URL('./engine-worker.mjs',import.meta.url),{
    workerData:{config:take.config,version:take.version,checks:take.checks},env:{},execArgv:[]
  });
  let timer;
  try{
    const files=await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(new Error('Kit timeout')),30000);
      worker.once('message',resolve);
      worker.once('error',reject);
      worker.once('exit',()=>reject(new Error('Incomplete street kit')));
    });
    return Object.entries(files).map(([filename,bytes])=>({filename,bytes:Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength)}));
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}

export function createStreetExporter({libraryFiles,executable,scratchRoot}){
  const writer=executable&&scratchRoot&&blenderSceneWriter(executable,script);
  let busy=false;
  async function verify(prior){
    try { for(const file of prior)await libraryFiles.verify(file); }
    catch { throw changed(); }
  }
  async function blend(kit,check) {
    if(!writer)throw new StudioError('Configure Blender on this Studio computer first.',409);
    await mkdir(scratchRoot,{recursive:true,mode:0o700});
    const scratch=await mkdtemp(join(scratchRoot,'street-'));
    try {
      for(const file of kit){
        if(!['street.glb','street.json','music.wav'].includes(file.filename))continue;
        await pipeline(libraryFiles.archiveChunks(file),createWriteStream(join(scratch,file.filename),{flags:'wx',mode:0o600}));
      }
      check();
      const out=join(scratch,'street.blend');
      const version=await writer(scratch,out,[out]);
      const bytes=await readFile(out);
      await verify(kit);
      return {files:[{filename:'street.blend',bytes}],version};
    } finally {await rm(scratch,{recursive:true,force:true,maxRetries:3});}
  }
  async function keep({store,p,id,digest,scene,check}){
    if(busy)throw new StudioError('Another street is exporting. Wait for it to finish and try again.',409);
    const take=store.streets.open(p,id);
    if(take.digest!==digest||!take.checks.clear)throw changed();
    const library=store.library.street;
    const prior=library.open(p,id,digest);
    if(scene&&!prior.length)throw new StudioError('Save the engine kit before creating a Blender scene.',409);
    busy=true;
    try {
      await verify(prior);
      check();
      const ids=prior.map(row=>row.id);
      if(prior.length&&(!scene||prior.some(f=>f.role==='blender')))return [];
      const {files,version}=scene?await blend(prior,check):{files:await generate(take)};
      check();
      return await libraryFiles.retainGeneratedSet(files,snapshots=>{
        check();
        return library.pin(p,id,digest,snapshots,ids,version);
      });
    }catch(error){
      if(error instanceof StudioError)throw error;
      throw new StudioError(scene?'The scene could not be saved. Check native Blender and free space on this host.':
        'The engine kit could not be saved. Check Studio dependencies and free space.',409);
    }finally {busy=false;}
  }
  async function download({store,p,id,response,check}){
    const take=store.streets.open(p,id);
    const kit=store.library.street.open(p,id,take.digest);
    if(!kit.length)throw new StudioError('Save a street kit before downloading.',409);
    const use=kit.filter(row=>baseFiles.includes(row.role));
    await verify(use);
    const {gameFiles}=await import('./exchange.mjs');
    const documents=await gameFiles();
    const files=use.map(version=>({version,path:version.filename}));
    response.setHeader('Cache-Control','no-store');
    return streamLibraryZip(response,libraryFiles,{
      filename:'street-kit-v'+take.version+'.zip',timestamp:take.created,documents,files,
      recheck(){
        check();
        const latest=store.library.street.open(p,id,take.digest);
        if(use.some(f=>!latest.some(g=>f.id===g.id&&f.sha256===g.sha256&&f.role===g.role)))throw changed();
      }
    });
  }
  return {keep,download,canBlend:!!writer};
}
