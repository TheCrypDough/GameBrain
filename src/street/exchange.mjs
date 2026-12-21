import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { streetGeometry } from './geometry.mjs';
import { lightPresets } from './plan.mjs';
import { streetManifest } from './manifest.mjs';
import { score,sampleRate } from './sound.mjs';

function soundtrack() {
  const samples=score();
  const bytes=Buffer.alloc(44+samples.byteLength);
  bytes.write('RIFF');
  bytes.writeUInt32LE(bytes.length-8,4);
  bytes.write('WAVEfmt ',8);
  bytes.writeUInt32LE(16,16);
  bytes.writeUInt16LE(1,20);
  bytes.writeUInt16LE(1,22);
  bytes.writeUInt32LE(sampleRate,24);
  bytes.writeUInt32LE(sampleRate*2,28);
  bytes.writeUInt16LE(2,32);
  bytes.writeUInt16LE(16,34);
  bytes.write('data',36);
  bytes.writeUInt32LE(samples.byteLength,40);
  for(let j=0;j<samples.length;j++)bytes.writeInt16LE(samples[j],44+j*2);
  return bytes;
}

const hex=c=>'#'+c.toString(16).padStart(6,'0');
export function createStreetFiles(take){
  const {model,texture,report}=streetGeometry(take.config);
  const files={'street.glb':model,'trims.png':texture,'music.wav':soundtrack()};
  const [horizon,zenith,sky,sun,fill,strength,water]=lightPresets[take.config.time];
  const manifest={...streetManifest(take),engineKit:1,
    lighting:{horizon:hex(horizon),zenith:hex(zenith),sky:hex(sky),sun:hex(sun),fill,strength,water:hex(water)},
    geometry:report,files:Object.entries(files).map(([filename,value])=>({
      filename,bytes:value.length,sha256:createHash('sha256').update(value).digest('hex')
    }))};
  files['street.json']=Buffer.from(JSON.stringify(manifest,null,2));
  return files;
}

export async function gameFiles(){
  return {
    'project.godot':`config_version=5

[application]
config/name="Street set"
run/main_scene="res://street.tscn"

[importer_defaults]
scene={
"animation/fps": 24.0,
"_subresources": {"nodes":{"PATH:AnimationPlayer":{"optimizer/enabled":false}}}
}

[display]
window/size/viewport_width=1152
window/size/viewport_height=648
window/stretch/mode="canvas_items"
window/stretch/aspect="expand"

[rendering]
renderer/rendering_method="gl_compatibility"
renderer/rendering_method.mobile="gl_compatibility"
`,
    'street.tscn':`[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://street.gd" id="1_walker"]

[node name="Market" type="Node3D"]
script = ExtResource("1_walker")
`,
    'street.gd':(await readFile(new URL('./street.gd',import.meta.url),'utf8')).replaceAll('\r\n','\n'),
    'README.md':`# Street set · game and film

Keep the whole folder together. Save separate Blender work outside this folder to avoid a second automatic import. Open project.godot in Godot 4. Wait for import to finish, then press Play. Collect three lights and bring them to the lighthouse. Press F to see the four-shot film, then F again to return. R restarts the walk. Arrows and WASD move on the road. Include *.json in the non-resource file filter when exporting.

## Edit the scene

- street.glb is a self-contained glTF 2.0 scene. Import it into a compatible 3D editor. Distances are metres. The lower gate is at (0,0,32), the upper gate at (0,rise,-32). X points east and Y points up. Use the Shop_W1 through Shop_E7 groups to move buildings. Changing meshes alone will leave the route and collision rules in place.
- street.json holds layout settings, 129 road points, shop and prop bounds, geometry totals, lighting, camera samples and file fingerprints. The included project imports cameras at 24 fps without discarding keys. The game uses the JSON for movement and restores the exact camera poses after import. Disable Use Original Poses on the Market node to use your own GLB camera edits. Use the settings in GameBrain to regenerate a version. Imported mesh edits do not travel back through the JSON.
- Camera_01 to Camera_04 share MarketFilm at 24 fps. Cut at frames 0, 72, 156 and 228. End before 288. On a 1-based timeline, use 1, 73, 157 and 229. FOV is vertical in degrees in the JSON. Use 16:9 to match the movie framing.
- trims.png is the original colour sheet embedded in the GLB. Multiply it by vertex colours. Keep horizontal repeat. Compare shutters, roof tiles, plaster and road at the first bend before changing materials. The terrain uses one reversible rise. Sky, lamp halos, water, stars and lighting are runtime effects. The Godot project uses a simpler environment and collectible shapes.
- music.wav is the original twelve-second score. Start it on the first frame.

## Before distribution

This is an editable project. The walk follows the spline and tests the stored footprints. Static collision bodies are provided for the shops and props. Add terrain physics for free movement outside this route. Test the target editor, scale, walk, camera switches, audio, lighting and frame budget before shipping. This kit includes the street name and settings. Keep private work local.
`
  };
}
