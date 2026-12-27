import {fileURLToPath} from 'node:url';
import {createSetExport} from '../blender/set-export.mjs';
import {captions} from './miniature.mjs';

const script=fileURLToPath(new URL('./scene.py',import.meta.url));
const set='One place at the pier.blend';

// This job has no creator-supplied inputs. Camera keys, materials, cues and
// the checked-in soundtrack are fixed to the original tour board.
export function createPierExport(executable,scratchRoot,turn){
  return createSetExport(executable,scratchRoot,turn,{
    script,set,kind:'pier',filename:'One-place-at-the-pier.zip',parameters:()=>[],
    guide:version=>({'Sound.vtt':captions,'Start here.md':instructions(version)})
  });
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
