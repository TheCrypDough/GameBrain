import {fileURLToPath} from 'node:url';
import {createSetExport} from '../blender/set-export.mjs';

const script=fileURLToPath(new URL('./scene.py',import.meta.url));

function guidance(version,{thread,snip}){
  function describe(name,{at,level},start){
    return level?`${name} starts at film frame ${start+at}, set to ${level}%.`:
      `${name} is muted. You can bring it back in the Video Sequencer.`;
  }
  return `# Thread of Hope

Open **Thread of Hope.blend** with Blender ${version} or a compatible version.
The 165 frames start at zero and play at 24 fps. Work in a copy.
This is the original 3D set with the selected rehearsal’s two sound controls.
Lights, materials and cameras are editable. Both original effects are packed.

- ${describe('Cotton and paper',thread,0)}
- ${describe('Scissors',snip,30)}
- The blades meet on frame 72. The view changes on frames 30 and 105.
- The sound strips end by the next cut, even if you delayed a cue.

Press Space to watch. Try muting the first strip. Does the moon seem heavier?
To change the final shot, select camera 03 and press F12 to render a still.
Your changes stay here until you bring a new render back into GameBrain.
`;
}

export function createMoonExport(executable,scratchRoot,turn){
  return createSetExport(executable,scratchRoot,turn,{
    script,set:'Thread of Hope.blend',kind:'moon',filename:'Thread-of-Hope.zip',
    parameters:({thread,snip})=>['--thread',String(thread.at),String(thread.level),'--snip',String(snip.at),String(snip.level)],
    guide:(version,plan)=>({'Start here.md':guidance(version,plan)})
  });
}
