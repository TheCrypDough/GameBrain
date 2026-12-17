import { readFile } from 'node:fs/promises';
import { inspectGlb, readGlbDocument } from '../glb-model.mjs';
import { waveBlob } from '../voice-wave.js';
import { StudioError } from '../studio-fields.mjs';
import { renderGlb } from './glb-worker.mjs';
import { endFrame, fps, firstBell, secondBell } from './gust-motion.mjs';
import { mix, rate, score } from './gust-sound.mjs';

const originals = ['main.gd','main.tscn','project.godot','coast.gdshader','harbor.glb.import'];
async function wave(track) {
  const pcm=Buffer.alloc(track.length*2);
  for(let i=0;i<track.length;i++)
    pcm.writeInt16LE(Math.round(Math.max(-1,Math.min(1,track[i]))*32767),2*i);
  return Buffer.from(await waveBlob(pcm,rate).arrayBuffer());
}

// This text only uses the artist's validated enums and the exercise clock.
// No title, asset name, turn log, creator cue, ID or free text is portable.
function notes({film,play}) {
  const shot=({size,focus,move})=>[size,focus,move].join(' / ');
  return `# The Second Bell

Two editable cameras on one performance, ${fps} fps, 16 by 9.

| Camera | Shot size / subject / move | Trigger |
| --- | --- | --- |
| FilmCamera | ${shot(film)} | Second bell at frame ${secondBell} |
| PlayCamera | ${shot(play)} | Player input |

## Watch, then play

Import project.godot in Godot 4.8 and run the main scene. Watch the film (F).
Play (P) and press Space or Turn now. Try waiting past both bells. Replay (R)
uses the last input from this session. Space pauses a running film or replay.

main.gd maps a turn to the same animation sample for both cameras. The sea loops.
The bells play once. The gust starts with the actual turn. The Godot project
keeps its own import settings to preserve 24 fps and normalizes the directional
lights for the default nonphysical renderer.

## Edit the shot

In Blender, start a new scene and remove the default objects. Set the frame
range to 0 through ${endFrame-1}, frame rate to ${fps} fps and output to 1920 by 1080.
Import harbor.glb as glTF 2.0. Select FilmCamera and make it the active camera.
Scrub the first bell at ${firstBell}, the second at ${secondBell}, then the end of the camera move
at ${secondBell+2*fps}. Switch to PlayCamera on the same frame to compare. Add film.wav
at frame 0 for the full film mix. Save a new .blend to keep your edits.

For other editors, import the GLB and check the SecondBell animation, both
22-degree vertical fields of view and all four directional lights. The GLB
contains a timed reference performance. An interactive host must hold the
take at the turn until the player acts.

Mina and the harbor are original rehearsal material. The editable set uses
geometry in place of the browser weather shaders and sampled shapes for the
hood. It uses no project media. The separate mono WAV files contain the sea,
bells and wind. Use these stems or the mixed film track, never both together.
`;
}

let active=false;
export async function cameraKit(shots) {
  if(active) throw new StudioError('A camera kit is already being prepared. Try again shortly.',429);
  active=true;
  try {
    const bytes=await renderGlb({shots});
    const counts=await inspectGlb(bytes,bytes.length);
    const model=await readGlbDocument(bytes,bytes.length);
    const take=model.animations[0];
    if(counts.animations!==1 || take.name!=='SecondBell' || model.cameras?.length!==2 ||
        !['FilmCamera','PlayCamera'].every(name=>model.nodes.some(node=>node.name===name && model.cameras[node.camera])) ||
        take.samplers.some(s=>Math.abs(model.accessors[s.input].max[0]*fps-endFrame+1)>.001)) {
      throw new StudioError('Could not verify both cameras and the complete performance.',409);
    }
    const files={'README.md':Buffer.from(notes(shots)), 'harbor.glb':bytes};
    for(const name of originals) {
      const src=await readFile(new URL('./second-bell/'+name,import.meta.url),'utf8');
      files[name]=Buffer.from(src.replaceAll('\r\n','\n'));
    }
    for(const [name,track] of Object.entries({...score(),film:mix()})) files[name+'.wav']=await wave(track);
    return files;
  } finally {
    active=false;
  }
}
