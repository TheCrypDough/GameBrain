import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {blenderSceneWriter} from '../blender-scene.mjs';
import {streamLibraryZip} from '../library-zip.mjs';
import {StudioError} from '../studio-fields.mjs';
import {regularFile} from '../studio-files.mjs';
import {captions} from './miniature.mjs';

const script=fileURLToPath(new URL('./scene.py',import.meta.url));
const set='One place at the pier.blend';

// This job has no creator-supplied inputs. Camera keys, materials, cues and
// the checked-in soundtrack are fixed to the original tour board.
export function createPierExport(executable,scratchRoot,turn){
  const write=blenderSceneWriter(executable,script);
  return async function pier({p,key,response,recheck}){
    const leave=await turn('pier',p,key);
    let work;
    try{
      recheck();
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      work=await mkdtemp(join(scratchRoot,'pier-'));
      const out=join(work,'set'),path=join(out,set);
      recheck();
      const version=await write(work,path,['--out',out]);
      recheck();
      const {handle,info}=await regularFile(path);
      let scene;
      try{
        if(info.size>64*1024*1024)throw new Error('Check the size of the set.');
        scene=await handle.readFile();
      }finally{await handle.close()}
      recheck();
      response.setHeader('Cache-Control','no-store');
      const documents={[set]:scene,'Sound.vtt':captions,'Start here.md':instructions(version)};
      return await streamLibraryZip(response,null,{filename:'One-place-at-the-pier.zip',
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

function instructions(version){
  return `# One place at the pier

Open **${set}** in Blender ${version} or a compatible version. The sound
is packed inside. Make your edits in a copy. No linked files are required.

Start in the camera view. Scrub from frame 0 to 155 at 24 frames a second.
Press Space to play or F12 to render the current picture.

- **0–47** — Follow the two letters around the paper crown.
- **48–119** — Where did the child draw the cat? Listen for the zipper.
- **120–155** — Compare the red shoes at 121 and 127. The engine has gone quiet.

Change what we see at 127. For example, move the third camera closer.
Render again. Which version helps you understand what the choice will cost?

The pictures are editable geometry, lights, shaders and cameras. Only the
sound strip uses the packed tour movie. Sound.vtt contains the three cues.
Your edits stay in this file until you bring a render into Studio.
`;
}
