import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join,basename} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {blenderSceneWriter} from '../blender-scene.mjs';
import {regularFile} from '../studio-files.mjs';
import {StudioError} from '../studio-fields.mjs';
import {streamLibraryZip} from '../library-zip.mjs';
import {blenderRuntime} from '../landscape/runtime.mjs';
import {packScene,sceneMaterials,scenePins,stagePacket} from './inside-save.mjs';
import {convertPerformance} from './film-download.mjs';

// Match an immutable saved performance without putting project or
// cast identifiers into either file. The token only detects mix-ups.
export function cameraSource(p,record){
  return createHash('sha256').update(JSON.stringify(['cameras-v1',p,record.take,record.id])).digest('hex');
}

const builder=new URL('./blender/performance.py',import.meta.url);
const read=async path=>(await readFile(path,'utf8')).replace(/\r\n?/gu,'\n');
const failed=()=>new StudioError('Blender could not assemble this performance. Download the scene kit or check the Blender connection.',503);

export function createPerformanceExporter({executable,scratchRoot}){
  if(!executable||!scratchRoot)return;
  const write=blenderSceneWriter(executable,fileURLToPath(builder));
  return async (files,check)=>{
    let folder;
    try{
      check();
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      folder=await mkdtemp(join(scratchRoot,'performance-'));
      await mkdir(join(folder,'media'),{mode:0o700});
      for(const [name,bytes] of Object.entries(files)){
        if(name!=='performance.json'&&!/^media\/item[0-9]+\.(glb|wav|png)$/u.test(name))throw failed();
        await writeFile(join(folder,name),bytes,{flag:'wx',mode:0o600});
      }
      check();
      const target=join(folder,'Performance.blend');
      const version=await write(folder,target,['--studio']);
      check();
      const {handle,info}=await regularFile(target);
      try{
        if(info.size>192*1024*1024)throw failed();
        const bytes=await handle.readFile();
        // A prepared scene must travel without references to this private job.
        if(bytes.includes(basename(folder)))throw failed();
        return {version,bytes};
      }finally{await handle.close();}
    }catch(error){
      if(error instanceof StudioError)throw error;
      throw failed();
    }finally{
      if(folder)await rm(folder,{recursive:true,force:true,maxRetries:4});
    }
  };
}

async function kit(data){
  const runtime=await blenderRuntime();
  return {...data,'performance.py':await read(builder),'return_cameras.py':await read(new URL('./blender/return_cameras.py',import.meta.url)),'README.md':await read(new URL('./blender/README.md',import.meta.url)),
    'private-scene.py':runtime['private-scene.py'],'build_landscape.py':runtime['build_landscape.py']};
}

export async function downloadPerformance(tools,p,record){
  const {store,request,response,formData,performanceExporter,libraryFiles}=tools;
  const {format,include}=await formData(request,1024,['format'],['include']);
  if(!['blend','kit'].includes(format))throw new StudioError('Choose the Blender scene or its portable kit.');
  if(format==='blend'&&!performanceExporter)throw new StudioError('Connect Blender on the Studio host or choose the portable kit.',409);
  if(sceneMaterials(record,undefined,true).length&&include!=='yes')throw new StudioError('Review and confirm the media for this performance.');
  function check(){
    tools.check();
    if(response.destroyed)throw new StudioError('The download closed.',409);
    scenePins(store,p,record);
  }
  return packScene(async()=>{
    check();
    const packet=await stagePacket(store,p,record,libraryFiles,check);
    check();
    const {film,files}=await convertPerformance(packet,response);
    check();
    film.cameraSource=cameraSource(p,record);
    const data={'performance.json':JSON.stringify(film)+'\n',...files};
    response.setHeader('Cache-Control','private, no-store');
    if(format==='kit')return streamLibraryZip(response,null,{
      filename:'GameBrain-Blender-performance.zip',documents:await kit(data),files:[],timestamp:Date.now(),recheck:check
    });
    const {version,bytes}=await performanceExporter(data,check);
    check();
    response.setHeader('Content-Type','application/octet-stream');
    response.setHeader('Content-Disposition','attachment; filename="Performance.blend"');
    response.setHeader('X-GameBrain-Blender',version);
    response.setHeader('Content-Length',bytes.length);
    response.end(bytes);
  });
}
