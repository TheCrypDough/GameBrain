import {fileURLToPath} from 'node:url';
import {createSetExport} from '../blender/set-export.mjs';
import {clockFilm,captions} from './miniature.mjs';

const script=fileURLToPath(new URL('./scene.py',import.meta.url));
const set=clockFilm.title+'.blend';

export function createClockExport(executable,scratchRoot,turn){
  return createSetExport(executable,scratchRoot,turn,{
    script,set,kind:clockFilm.kind,filename:clockFilm.zip,parameters:()=>[],
    guide:version=>({'Sound.vtt':captions,'Start here.md':instructions(version)})
  });
}

function instructions(version){
  return `# One turn

Open **${set}** in Blender ${version} or a compatible version.
Save a working copy. Everything you need, including the sound, is packed.

**Who turned the key?** Press Space to watch. Scrub at 24 frames per second.

| Frames | Watch for | Listen for |
| --- | --- | --- |
| 0–71 | The second hand misses the same notch twice. | Clocks stopping |
| 72–167 | Follow the worn chair up to the brass key. | A single ferry bell |
| 168–227 | Compare 183, 199 and 204. The key moves first. | Brass on the ring |

Try a closer view at frame 199. Select **03 • The other hand** under
**07 • Cameras**, increase the focal length and press F12. Does the key
still move before you expect it to? Use **Image → Save As** for a PNG.

To change the gesture, select **03 • A hand on the key** under **08 • Mara**.
The fingers bend at their hinges. The winding key has its own animation.
Only the sound strip uses the packed tour movie. Sound.vtt describes the cues.

In the private tour with media enabled, choose **Direct the opening → Watch
→ Rehearsal MP4**. Use **Add from this device** to try your PNG or a new
render. Save a rehearsal to compare it with the directions. The original
set, chapter and shot timings stay available.
`;
}
