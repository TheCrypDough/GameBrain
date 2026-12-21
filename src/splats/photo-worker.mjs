import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { installedPhotoTools,weightHash } from './tools.mjs';
import { gridLimit,readGrid } from './photo.mjs';

export const photoLimit=16*1024*1024;
const script=fileURLToPath(new URL('./depth.py',import.meta.url));
export const setupHelp='Run npm run setup:splats on the Studio host and restart Studio to make photo splats.';
const invalid='Use a still PNG, JPEG or WebP up to 16 MiB, 24 megapixels and 4:1, at least 32 pixels on each side.';

export function photoWorker(tools=installedPhotoTools()){
  if(!tools)return null;
  let active=false;
  const env=Object.fromEntries(['SystemRoot','WINDIR','USERPROFILE','LOCALAPPDATA','LANG','PATH','HOME','TEMP','TMP','TMPDIR']
    .filter(key=>process.env[key]).map(key=>[key,process.env[key]]));
  return async function run(source,map){
    if(active)throw new Error('Another photo is processing. Try again in a moment.');
    for(const bytes of map==null?[source]:[source,map])
      if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>photoLimit)throw new Error(invalid);
    const header=Buffer.alloc(4);
    header.writeUInt32LE(source.length);
    active=true;
    try{
      const raw=await new Promise((resolve,reject)=>{
        const child=execFile(tools.python,['-I','-B',script,tools.model,weightHash],
          {encoding:'buffer',env,windowsHide:true,timeout:60000,maxBuffer:20+gridLimit*6},
          (err,output)=>{
            if(!err)return resolve(output);
            const message=err.code===3?invalid:err.code===4?'The depth image must match the photo dimensions after rotation.':
              err.killed?'The local depth worker timed out. Try a smaller image.':setupHelp;
            reject(new Error(message));
          });
        child.stdin?.on('error',()=>{/* A stopped process reports through the completion callback. */});
        child.stdin?.write(header);
        child.stdin?.write(source);
        child.stdin?.end(map);
      });
      return readGrid(raw);
    }finally{active=false;}
  };
}
