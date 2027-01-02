import { readFile } from 'node:fs/promises';
import { rehearsalPage } from './rehearse.mjs';

export const layoutProject=`config_version=5

[application]
config/name="Walkthrough"
run/main_scene="res://layout.tscn"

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
`;
const scene=`[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://layout.gd" id="1_walk"]

[node name="Layout" type="Node3D"]
script = ExtResource("1_walk")
`;

function stageInstructions(stage,film){
  const [east,up,south]=(film.frames[0]||film.start).eye;
  const cm=[-south,east,up].map(n=>(n*100).toFixed(2)).join(', ');
  return [
    '## Load the shot in Unreal or a film tool','',
    'Open Unreal/Check.html in a browser to view the camera at any frame and compare your editor readings. Choose the installed Build.version before entering results. This private page works offline with the scene data in this export. Its report identifies the source layers and the selected files. It cannot verify the live editor or authorize a release.',
    '',
    'Open Unreal/Stage/Walkthrough.usda for the set. Compare Unreal/Stage/Collision.usda in another viewport or level. Both reference Shot.usda. Keep the maps folder beside the layers. Work in a copy.',
    '',
    '1. Open Unreal/SetStudy.uproject in Unreal '+stage.target+'. It requests the USD Importer plugin in this study only. Start an empty level. There is no automatic import or prebuilt map.',
    '2. Choose Window → Virtual Production → USD Stage. In that panel choose File → Open and select Walkthrough.usda. Keep the stage at the origin, scale 1. Put changes in a separate edit layer.',
    '3. Select the USD Stage Actor. Open its Level Sequence in Details. Pilot the Walkthrough camera at frame 0. Check a doorway and the 16:9 frame. Inspect the camera and lens through frame '+stage.last+' at 24 fps. A single frame means no camera route was drawn.',
    '4. Open Collision.usda separately. Each proxy names its owner on the parent and has a static triangle collision schema. Verify collision in the target before play. Check glass, doorways, furniture and the edge of the floor. There is no automatic floor beyond the slabs in USD.',
    '5. Save a screenshot from the same frame of both layers with engine build and import settings. Use a separate level before importing assets into another project.',
    '',
    'Stage centimetres run north, west, up. In Unreal expect X north, Y east, Z up. First camera in Unreal centimetres ('+cm+'). Check conversion and scale in the target. The lens uses a 36 mm horizontal gate. Surface appearance, daylight, collision and the imported camera all need editor review.',
    'The USD layers include a key and fill. The set can include glowing fixtures. Adjust exposure, surroundings and floor beyond the set in your editor. Any aligned photo model is separate. Follow its placement instructions below.',
    'https://dev.epicgames.com/documentation/en-us/unreal-engine/usd-stage-editor-quick-start-in-unreal-engine',''
  ];
}

function instructions({scan,checks,film,geometry,quality,light,stage},version,linked){
  const lines=[
    '# Walkthrough · private working copy',
    '',
    'Keep this folder together. Physical layouts can identify a private place. Check permissions and credits before sharing.',
    '',
    ...(linked?[
      '## Build together in Blender '+version,
      '',
      'Open native/Inspect.html in a browser to find a part, its file, material slots and linked collision. Start from a copy of the entire folder.',
      'Open native/Stage.blend for the shot. Keep Ground.blend, Architecture.blend and Props.blend beside it. Edit one department in its file, save and reopen Stage. Each artist has a reference camera and sun. The assembled shot uses the Stage camera and sun.',
      'Blender uses metres with X east, Y north and Z up. Keep the world origin, layer names and object names. Use a single-user material to isolate a change. Check the same frame in both lights and walk the clearance again.',
      'To compare one furnishing in Studio, use Object Mode in Props.blend. Keep the name and scale. Use G then Shift+Z to move along the floor or R then Z to turn. Select only that prop. Export glTF 2.0 as GLB with Selected Objects, Custom Properties and +Y Up. Leave animations off.',
      'In the same saved layout open Linked set → Bring back a prop. Review the move before keeping it. GameBrain reads the position and turn. Geometry, materials and the GLB stay on the device.',
      'The part list, GLBs, gameplay and portable plan describe the original export. Re-export the plan after keeping a placement.',
      ''
    ]:[]),
    ...(stage?stageInstructions(stage,film):[]),
    '## Play',
    '',
    'Import project.godot into Godot 4, let import finish and press Play. Move with WASD, the arrows or the four controls. Drag to look and use R to reset.',
    'F plays the film if you marked a route. Space takes over at the current view where the standing player fits. Use F again to go back to the start.',
    'The player stays on one level. The ground beyond the drawn floor is a practice surface. Add layout.json to the non-resource export filter when building an executable.',
    '',
    '## Edit',
    '',
    '- Import layout.glb as a scene. Each floor, ceiling, wall, opening and furnishing has its own pivot. Materials multiply the base color by the mesh vertex colors. Use repeat wrapping.',
    '- collision.glb contains closed simplified shapes. Hide the proxy from the camera. Windows block movement. Doors have a clear opening below the beam. Godot generates static collision from these shapes.',
    '- Move the visible parts and their matching proxies together. Inspect owner in the collision node extras. Recheck the route after edits.',
    '- layout.json holds the plan in metres, camera, geometry counts, lighting and route checks. Open it with Plans & revisions → Open geometry file in GameBrain to edit the source plan. Changes in another editor do not write back.',
    ...(light.time==='measured'?['- Measured light. The plan holds sky irradiance, optional direct sun, rotation and exposure adjustments. The panorama stays in the original project. Do not add a second sun or a full-strength HDRI on top. Check exposure per renderer.']:[]),
    '- Local east is X, up is Y, north is −Z. Unreal positions in centimetres are 100 × (−Z, X, Y). Check the forward axis of the scene importer and compare a doorway and the first camera before building more.',
    '',
    '## Film',
    '',
    'The Walkthrough camera uses 16:9. The GLB stores the opening field of view. For lens changes use film.frames in layout.json. Horizontal angles are in degrees. Frame zero is the first sample, frame one in Blender. Godot restores each pose and field of view.',
    'Lighting is a starting point. The coastal background and temporary highlights stay in GameBrain.',
    '',
    '- '+(film.frames.length?film.frames.length+' samples at 24 fps':'Start camera only'),
    '- '+quality+' · '+light.time+' · '+geometry.triangles+' triangles · '+geometry.objects+' editable objects',
    '- '+geometry.texturesBytes+' bytes of base map pixels before mipmaps',
    '- '+(checks.issues.length?checks.issues.join(' '):'Local layout checks clear. Try the imported route again in the target engine.'),
  ];
  if(checks.walkHit)lines.push('- Standing clearance fails at frame '+(checks.walkHit.frame+1)+'.');
  if(version&&!linked)lines.push('','Open native/layout.blend in Blender '+version+' or a compatible version. The active camera includes the lens changes. Collision is in a hidden collection. The scene includes its textures.');
  if(scan)lines.push('','## Aligned photo model','',
    'See native/CREDITS.txt. native/view.ply contains the trained appearance. It can reveal faces, text and details around the subject. Inspect it privately.',
    scan.kept?'The two measured models were rotated and cropped at one doorway. A contributes '+scan.kept[0]+' centres and B contributes '+scan.kept[1]+'. Both shape and directional colour are in layout axes. Check the seam. Wide splats and reflections can cross it.':
    scan.metric?'A supplied distance sets the scale. Check a second known distance before relying on it.':'Scale is estimated. Calibrate a known distance before relying on physical dimensions.',
    'The Godot project displays the geometry. The photo model needs a separate splat renderer. In Blender 5.3 the optional scene opens with the photo model visible. Switch the Geometry and Photo model collections to inspect each layer.',
    'The trained coordinates map to the layout by subtracting scan.origin, multiplying by scan.rows and scaling by scan.scale. Use the original PLY orientation for directional color.',
    'Unreal 5.9 offers an experimental Gaussian Splats plugin. In a test project enable it and import the PLY with Right Handed X Right, Y Up, Z Back and Import Scale 100. Automatic PLY import uses different axes.',
    'Apply scan.unreal.rotationRows as a row-major rotation on column vectors, translationCm as the actor location and scale as uniform actor scale. Keep proxies in layout space. Inspect placement, directional color, a window and a doorway before use. Native Unreal import still needs a target test.',
    'https://dev.epicgames.com/documentation/unreal-engine/gaussian-splats-technical-reference-in-unreal-engine');
  return lines.join('\n')+'\n';
}
const script=async name=>(await readFile(new URL(name,import.meta.url),'utf8')).replaceAll('\r\n','\n');

export async function connectedProject(){
  return {'project.godot':layoutProject,
    'layout.tscn':`[gd_scene load_steps=3 format=3]

[ext_resource type="Script" path="res://connected.gd" id="1_walk"]
[ext_resource type="PackedScene" path="res://layout.glb" id="2_layout"]

[node name="Location" type="Node3D"]
script = ExtResource("1_walk")

[node name="Set" parent="." instance=ExtResource("2_layout")]
`,
    'layout.gd':await script('./layout.gd'),'connected.gd':await script('./connected.gd')};
}

export async function gameDocuments(manifest,version,linked=false){
  return {'project.godot':layoutProject,'layout.tscn':scene,
    ...(manifest.stage?{'Unreal/Check.html':await rehearsalPage(manifest)}:{}),
    'layout.gd':await script('./layout.gd'),
    'README.md':instructions(manifest,version,linked),
    ...(manifest.scan||version?{'native/.gdignore':''}:{})};
}
