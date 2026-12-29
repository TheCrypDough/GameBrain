import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Worker} from 'node:worker_threads';
import {StudioError} from '../studio-fields.mjs';
import {regularFile} from '../studio-files.mjs';
import {blenderSceneWriter} from '../blender-scene.mjs';
import {readLand,readView} from './plan.mjs';
import {readSurface} from './surfaces.mjs';
import {readShots} from './shots.mjs';

const script=fileURLToPath(new URL('./blender/build_landscape.py',import.meta.url));
const failed=()=>new StudioError('Blender could not build this scene. Try the scene kit or check the Blender connection.',503);

function settings(data){
  try{
    const file=JSON.parse(data),land=readLand(file),surface=readSurface(file);
    const {position:view,clock}=readView(file),opening=readShots(file);
    const {mode}=file;
    if(!view||!['bare','groves','individual'].includes(mode))throw new Error();
    // Project notes, look references, names and paths are never passed
    // through to the generator. A file from the browser is not an input.
    return {mode,land,surface,clock,view,opening};
  }catch{throw new StudioError('Check the vegetation, terrain and camera settings.');}
}

function generate(input){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./native-export.mjs',import.meta.url),{execArgv:[],workerData:input});
    let result;
    const timer=setTimeout(()=>void worker.terminate(),45000);
    worker.once('message',payload=>{result=payload;});
    worker.once('error',reject);
    worker.once('exit',code=>{
      clearTimeout(timer);
      if(code||!result)reject(failed());
      else resolve(result);
    });
  });
}

export function createLandscapeExporter({executable,scratchRoot}){
  if(!executable||!scratchRoot)return;
  const write=blenderSceneWriter(executable,script);
  let busy=false;
  return async (data,check)=>{
    const input=settings(data);
    if(busy)throw new StudioError('A landscape is already building. Try again when it finishes.',409);
    busy=true;
    let folder;
    try{
      check();
      const {model,sheet}=await generate(input);
      check();
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      folder=await mkdtemp(join(scratchRoot,'landscape-'));
      const options={flag:'wx',mode:0o600};
      await writeFile(join(folder,'Landscape.glb'),new Uint8Array(model),options);
      await writeFile(join(folder,'cameras.json'),JSON.stringify(sheet),options);
      const target=join(folder,'Landscape.blend');
      check();
      const version=await write(folder,target,['--studio']);
      check();
      const {handle,info}=await regularFile(target);
      try{
        if(info.size>64*1024*1024)throw failed();
        const bytes=await handle.readFile();
        check();
        return {version,bytes};
      }finally{await handle.close();}
    }catch(error){
      if(error instanceof StudioError)throw error;
      throw failed();
    }finally{
      try{if(folder)await rm(folder,{recursive:true,force:true,maxRetries:3});}
      finally{busy=false;}
    }
  };
}

export async function downloadBlend({request,response,formData,exporter,check}){
  if(!exporter)throw new StudioError('Connect Blender on the Studio host or use the portable scene kit.',409);
  const {data}=await formData(request,16384,['data']);
  check();
  const {bytes,version}=await exporter(data,check);
  check();
  response.setHeader('Content-Type','application/octet-stream');
  response.setHeader('Content-Disposition','attachment; filename="Landscape.blend"');
  response.setHeader('X-GameBrain-Blender',version);
  response.setHeader('Content-Length',bytes.length);
  response.end(bytes);
}
