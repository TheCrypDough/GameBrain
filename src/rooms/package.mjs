import { readFile } from 'node:fs/promises';

const project=`config_version=5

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

function instructions({scan,checks,film,geometry,quality,light},version){
  const lines=[
    '# Walkthrough · private working copy',
    '',
    'Keep this folder together. Physical layouts can identify a private place. Check permissions and credits before sharing.',
    '',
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
  if(version)lines.push('','Open native/layout.blend in Blender '+version+' or a compatible version. The active camera includes the lens changes. Collision is in a hidden collection. The scene includes its textures.');
  if(scan)lines.push('','## Aligned photo model','',
    'See native/CREDITS.txt. native/view.ply contains the trained appearance. It can reveal faces, text and details around the subject. Inspect it privately.',
    scan.metric?'A supplied distance sets the scale. Check a second known distance before relying on it.':'Scale is estimated. Calibrate a known distance before relying on physical dimensions.',
    'The Godot project displays the geometry. The photo model needs a separate splat renderer. In Blender 5.3 the optional scene opens with the photo model visible. Switch the Geometry and Photo model collections to inspect each layer.',
    'The trained coordinates map to the layout by subtracting scan.origin, multiplying by scan.rows and scaling by scan.scale. Use the original PLY orientation for directional color.',
    'Unreal 5.9 offers an experimental Gaussian Splats plugin. In a test project enable it and import the PLY with Right Handed X Right, Y Up, Z Back and Import Scale 100. Automatic PLY import uses different axes.',
    'Apply scan.unreal.rotationRows as a row-major rotation on column vectors, translationCm as the actor location and scale as uniform actor scale. Keep proxies in layout space. Inspect placement, directional color, a window and a doorway before use. Native Unreal import still needs a target test.',
    'https://dev.epicgames.com/documentation/unreal-engine/gaussian-splats-technical-reference-in-unreal-engine');
  return lines.join('\n')+'\n';
}
export async function gameDocuments(manifest,version){
  return {'project.godot':project,'layout.tscn':scene,
    'layout.gd':(await readFile(new URL('./layout.gd',import.meta.url),'utf8')).replaceAll('\r\n','\n'),
    'README.md':instructions(manifest,version),
    ...(manifest.scan||version?{'native/.gdignore':''}:{})};
}
