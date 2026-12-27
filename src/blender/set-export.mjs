import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {blenderSceneWriter} from '../blender-scene.mjs';
import {streamLibraryZip} from '../library-zip.mjs';
import {StudioError} from '../studio-fields.mjs';
import {regularFile} from '../studio-files.mjs';

// Studio supplies a fixed script and filenames for each original tour set.
// Plan values have been checked against the selected read-only rehearsal.
export function createSetExport(executable,scratchRoot,turn,{script,set,kind,filename,parameters,guide}){
  const write=blenderSceneWriter(executable,script);
  return async function exportSet({p,key,response,recheck,plan}){
    const leave=await turn(kind,p,key);
    let work;
    try{
      recheck();
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      work=await mkdtemp(join(scratchRoot,kind+'-'));
      const out=join(work,'set'),path=join(out,set);
      recheck();
      const version=await write(work,path,['--out',out,...parameters(plan)]);
      recheck();
      const {handle,info}=await regularFile(path);
      let scene;
      try{
        if(info.size>64*1024*1024)throw new Error('Check the size of the set.');
        scene=await handle.readFile();
      }finally{await handle.close()}
      recheck();
      response.setHeader('Cache-Control','no-store');
      const documents={[set]:scene,...guide(version,plan)};
      return await streamLibraryZip(response,null,{filename,
        timestamp:info.mtime,documents,files:[],recheck});
    }catch(error){
      if(error instanceof StudioError||response.headersSent||response.destroyed)throw error;
      throw new StudioError('Could not prepare the miniatures. Check Blender on the Studio host. You can still watch the film.',409);
    }finally{
      try{if(work)await rm(work,{recursive:true,force:true,maxRetries:3})}
      finally{leave()}
    }
  };
}
