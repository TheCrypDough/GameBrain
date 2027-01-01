import {unrealCurves,unityClock,unityPlayer} from './timing-engines.mjs';
import {cueKinds} from './pulse.mjs';

function clock(n){
  return +n.toFixed(9);
}

function markerName({kind,frame}){
  return cueKinds[kind].replace(' ','_')+'_f'+frame;
}

function project({fps,first,until,cues},size){
  // Bloodshot receives one private movie with its selected mix. This
  // project is deliberately separate from the multi-source edit round trip.
  const markers=Object.fromEntries(cues.map(cue=>[markerName(cue),{
    clip:'excerpt',edge:'start',offset:cue.offset
  }]));
  return {version:1,rate:String(fps),size,media:{preview:'preview.mp4'},markers,
    clips:[{id:'excerpt',track:0,src:'preview',at:0,in:0,duration:until-first,fit:'contain'}]};
}

function godot({fps,first,until,cues,signal}){
  const level=signal.levels;
  const times=level.map((_,i)=>clock(i/fps));
  const colors={cut:'1,0.77,0.38',light:'1,0.94,0.68',motion:'0.55,0.95,0.79',sound:'0.62,0.76,1',control:'1,0.58,0.6'};
  const markers=cues.map(c=>`{
"color": Color(${colors[c.kind]},1),
"name": &"${markerName(c)}",
"time": ${clock(c.offset/fps)}
}`);
  return `[gd_scene load_steps=3 format=3]

[sub_resource type="Animation" id="Animation_cues"]
resource_name = "Cues"
length = ${clock((until-first)/fps)}
step = ${clock(1/fps)}
markers = [${markers.join(', ')}]
tracks/0/type = "value"
tracks/0/path = NodePath("Beacon:light_energy")
tracks/0/interp = 1
tracks/0/loop_wrap = false
tracks/0/keys = {
"times": PackedFloat32Array(${times.join(', ')}),
"transitions": PackedFloat32Array(${level.map(()=>1).join(', ')}),
"update": 0,
"values": [${level.map(v=>clock(.35+1.65*v)).join(', ')}]
}

[sub_resource type="AnimationLibrary" id="Library_cues"]
_data = {&"Cues": SubResource("Animation_cues")}

[node name="SoundCues" type="Node3D"]

[node name="Beacon" type="OmniLight3D" parent="."]
light_color = Color(1,0.76,0.48,1)
light_energy = ${clock(.35+1.65*level[0])}

[node name="Player" type="AnimationPlayer" parent="."]
libraries = {&"": SubResource("Library_cues")}
`;
}

// Run from an extracted package. Add a new scene without deleting or
// writing the current file. Never interpret a name or path from the JSON.
const blender=`"""Load GameBrain timing into a new Blender 5 scene. Save it yourself."""
from pathlib import Path
import json
import math
import bpy

space = bpy.context.space_data
source = bpy.path.abspath(space.text.filepath) if space and space.type == "TEXT_EDITOR" and space.text and space.text.filepath else __file__
base = Path(source).resolve().parent
movie = base / "preview.mp4"
if not movie.is_file():
    raise ValueError("Extract the entire timing project first.")
timing = (base / "timing.json").read_bytes()
if len(timing) > 128000:
    raise ValueError("Check the size of timing.json.")
data = json.loads(timing)
first, end, fps = data["first"], data["until"], data["fps"]
levels, cues = data["signal"]["levels"], data["cues"]
labels = {"cut":"Cut", "motion":"Movement", "sound":"Sound", "control":"Player_action", "light":"Light"}
if not (data["format"] == "gamebrain.sound-cues.v1" and all(type(x) is int for x in (first, end, fps))
        and 0 <= first < end <= 1048574 and fps in (24,25,30,48,50,60)
        and len(levels) == end-first <= 30*fps and len(cues) <= 24
        and all(type(v) in (int,float) and math.isfinite(v) and 0 <= v <= 1 for v in levels)
        and all(c["kind"] in labels and type(c["frame"]) is int and first <= c["frame"] < end for c in cues)):
    raise ValueError("Check the exported frame range and markers.")

scene = bpy.data.scenes.new("Sound cues")
scene.render.fps, scene.render.fps_base = fps, 1.0
scene.frame_start, scene.frame_end = first, end-1
strips = scene.sequence_editor_create().strips
picture = strips.new_movie("Preview", str(movie), channel=1, frame_start=first)
duration = picture.content_duration if hasattr(picture, "content_duration") else picture.frame_duration
if duration != end - first:
    raise ValueError("Preview length changed. Use the original timing package.")
strips.new_sound("Mix", str(movie), channel=2, frame_start=first)
scene.render.resolution_x = picture.elements[0].orig_width
scene.render.resolution_y = picture.elements[0].orig_height
scene.render.resolution_percentage = 100
for cue in cues:
    frame = cue["frame"]
    scene.timeline_markers.new(labels[cue["kind"]] + "_f" + str(frame), frame=frame)

light = bpy.data.lights.new("Beacon", "POINT")
rig = bpy.data.objects.new("Beacon", light)
scene.collection.objects.link(rig)
rig.location = (0, 0, 2)
for frame, value in enumerate(levels, first):
    light.energy = 35.0 + 165.0 * value
    light.keyframe_insert(data_path="energy", frame=frame)
scene.frame_set(first)
if bpy.context.window:
    bpy.context.window.scene = scene
print("GameBrain cues ready", first, end-1, fps)
`;

export function timingFiles(sheet,size){
  const {first,until,fps,cues}=sheet;
  const lines=['Name,EditFrame,PreviewFrame,PreviewSeconds,Kind',...cues.map(c=>
    [markerName(c),c.frame,c.offset,clock(c.offset/fps),c.kind].join(','))];
  const guide=`# GameBrain · Sound cues

Private timing project v1 · ${fps} fps · edit frames ${first} through ${until-1}

The picture and mix in preview.mp4 are the complete selected excerpt. Check rights before sharing. Keep these files together.

## Review

Open preview.mp4. Its first frame is zero, corresponding to edit frame ${first}. markers.csv lists both clocks for the ${cues.length} chosen markers. timing.json includes linear levels for every frame. The until value is exclusive. Only markers you chose are included.

## Bloodshot 0.1.1 or 0.1.2

Run the following in this folder.

    bloodshot project validate cut.json
    bloodshot project inspect cut.json --at f${cues[0]?.offset??0}

The markers move with this one clip. This is a timing reference. To revise the original trims and bring them back to Studio, use Download editable cut instead.

## Blender 5

Open a new Blender file. In the Scripting workspace, open blender_cues.py from this folder. Review it and choose Run Script. In the new Sound cues scene, use the Video Sequencer for picture, mix and markers. The Beacon point light has an editable energy curve in the Graph Editor. Nothing is saved automatically. Save a new file beside the movie. Use Make All Paths Relative before moving a saved file.

## Godot 4.8

Copy SoundCues.tscn into a project and instance it near a surface. Open Player in the Animation panel. Play Cues to drive the Beacon light and inspect the markers. Its time zero is edit frame ${first}. Start your game audio on that same clock. The MP4 is a separate reference and no scripts run at scene load.

## Unreal Engine 5.9

Import GameBrainCurves.csv as a Curve Table with Linear interpolation. Evaluate SoundLevel at local seconds to drive a light or material. EditFrame gives the original frame number. CutCue, LightCue, MovementCue, SoundCue and PlayerActionCue are one-frame markers. Read each frame crossed during playback once, sampling at local frame / fps and testing for a value above 0.5. On a seek, skip directly to the destination. Stop at the last frame so the final key cannot continue firing.

## Unity

Use one copy of CueClock.cs and GameBrainCuePlayer.cs per project. Import timing.json and preview.mp4 together. Attach GameBrainCuePlayer to an object. Assign Timing to the JSON, Movie to the VideoPlayer for preview.mp4 and optionally Beacon to a Light. Connect On Cue to a method taking the marker kind and original edit frame. Only connect actions intended for this preview.

The component observes playback. Use SeekMovie for a silent seek and call Rewind before playing again after the end. For a custom game timeline leave Movie empty. Call AdvanceFrame with the local frame, SeekFrame to jump without firing skipped events, and Rewind to start a new pass. Check imports and timing in your target editor and build.

The lights follow the mix at picture-frame boundaries. Adjust the strength for your scene. Review fast changes before using them with an audience.
`;
  return {'Read me.md':guide,'timing.json':JSON.stringify(sheet,null,2)+'\n',
    'markers.csv':lines.join('\r\n')+'\r\n','cut.json':JSON.stringify(project(sheet,size),null,2)+'\n',
    'GameBrainCurves.csv':unrealCurves(sheet),'CueClock.cs':unityClock,'GameBrainCuePlayer.cs':unityPlayer,
    'blender_cues.py':blender,'SoundCues.tscn':godot(sheet)};
}
