import { StudioError } from '../studio-fields.mjs';
import { streamLibraryZip } from '../library-zip.mjs';

function godotKit({frames,states,atlas,pivot}){
  const first=states[0].name;
  const rect=({x,y,w,h})=>`Rect2(${x}, ${y}, ${w}, ${h})`;
  const clips=states.map(s=>{
    const textures=frames.slice(s.first-1,s.last).map(f=>
      `{"duration": 1.0, "texture": SubResource("Pose_${f.cell}")}`);
    return `{"frames": [${textures.join(',\n')}], "loop": ${s.loop}, "name": &"${s.name}", "speed": ${s.speed}.0}`;
  });
  // Static resources. Only validated numbers and single-token state names are
  // used by this project. Source titles or directions cannot turn into code.
  const scale=Math.max(.01,Math.min(5,215/Math.max(atlas.cellWidth,atlas.cellHeight)));
  return {
    'project.godot':`config_version=5

[application]
config/name="GameBrain sprite preview"
run/main_scene="res://preview.tscn"

[display]
window/size/viewport_width=640
window/size/viewport_height=420
window/stretch/mode="canvas_items"

[rendering]
renderer/rendering_method="gl_compatibility"
environment/defaults/default_clear_color=Color(0.06, 0.085, 0.15, 1)
`,
    'animations.tres':`[gd_resource type="SpriteFrames" load_steps=${frames.length+2} format=3]

[ext_resource type="Texture2D" path="res://sprites.png" id="1_sheet"]

${frames.map(f=>`[sub_resource type="AtlasTexture" id="Pose_${f.cell}"]
atlas = ExtResource("1_sheet")
region = ${rect(f.packed)}
filter_clip = true`).join('\n\n')}

[resource]
animations = [${clips.join(',\n')}]
`,
    'preview.tscn':`[gd_scene load_steps=3 format=3]

[ext_resource type="SpriteFrames" path="res://animations.tres" id="1_frames"]
[ext_resource type="Script" path="res://preview.gd" id="2_play"]

[node name="Stage" type="Node2D"]
script = ExtResource("2_play")

[node name="Player" type="AnimatedSprite2D" parent="."]
texture_filter = 1
position = Vector2(${320+(pivot.x-atlas.cellWidth/2)*scale}, ${185+(pivot.y-atlas.cellHeight/2)*scale})
scale = Vector2(${scale}, ${scale})
sprite_frames = ExtResource("1_frames")
animation = &"${first}"
autoplay = "${first}"
centered = false
offset = Vector2(${-pivot.x}, ${-pivot.y})

[node name="Info" type="Label" parent="."]
offset_left = 12.0
offset_top = 360.0
offset_right = 628.0
offset_bottom = 408.0
horizontal_alignment = 1
`,
    'preview.gd':`extends Node2D

const NAMES = ${JSON.stringify(states.map(s=>s.name))}
var state := 0

func _ready():
    show_state()

func show_state():
    $Player.stop()
    $Player.play(NAMES[state])
    $Info.text = NAMES[state] + "    /    Press Space or tap to switch"

func _unhandled_input(event):
    if event.is_action_pressed("ui_accept") or (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT):
        state = (state + 1) % NAMES.size()
        show_state()
`
  };
}

function webKit({atlas,states}){
  return {
    'preview.html':`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>GameBrain · Sprite preview</title>
<link rel="stylesheet" href="preview.css">
<main><h1>Sprite preview</h1><canvas width="${atlas.cellWidth}" height="${atlas.cellHeight}" aria-label="Sprite playback"></canvas>
<p id="state" aria-live="polite"></p><nav aria-label="Animation"></nav><button id="pause">Pause</button></main>
<script src="preview.js"></script></html>`,
    'preview.css':`body{margin:0;color:#eaf6ff;font:16px/1.4 system-ui;background:#10172b}
main{max-width:48rem;margin:5vh auto;text-align:center;padding:1rem;overflow-wrap:anywhere}
h1{font-size:1.25rem}canvas{image-rendering:pixelated;max-width:90%;max-height:53vh;width:${Math.round(330*atlas.cellWidth/Math.max(atlas.cellWidth,atlas.cellHeight))}px}
button{background:#293456;color:inherit;border:1px solid #56729c;font:inherit;border-radius:.5rem;padding:.6rem 1rem;margin:.2rem;min-height:44px}
button[aria-pressed=true]{background:#9cf0d4;color:#112137}#pause{margin-top:1rem}`,
    'preview.js':`'use strict';
const states=${JSON.stringify(states)},canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d');
const label=document.querySelector('#state'),pause=document.querySelector('#pause'),image=new Image();
let start=0,active,now=0,running=true;
function draw(time){
  if(!active||!image.naturalWidth)return;
  const ticks=Math.floor(time*active.speed/1000),length=active.last-active.first+1;
  const index=active.first-1+(active.loop?ticks%length:Math.min(ticks,length-1));
  const {width:w,height:h}=canvas;
  canvas.dataset.cell=String(index+1);
  ctx.clearRect(0,0,w,h);
  ctx.drawImage(image,(index*w)%image.width,Math.floor(index*w/image.width)*h,w,h,0,0,w,h);
}
function animate(t){
  if(running){now=Math.max(0,t-start);draw(now)}
  requestAnimationFrame(animate);
}
function select(state){
  active=state;start=performance.now();now=0;draw(0);label.textContent=state.name+' · '+state.speed+' fps';
  running=true;pause.textContent='Pause';
  for(const b of document.querySelectorAll('nav button'))b.setAttribute('aria-pressed',String(b.textContent===state.name));
}
pause.onclick=()=>{running=!running;start=performance.now()-now;pause.textContent=running?'Pause':'Resume'};
for(const s of states){
  const b=document.createElement('button');b.textContent=s.name;b.onclick=()=>select(s);document.querySelector('nav').append(b);
}
image.onload=()=>{select(states[0]);requestAnimationFrame(animate)};
image.onerror=()=>{label.textContent='Keep sprites.png next to this viewer.'};
image.src='sprites.png';
`
  };
}

export function packageSheet(saved){
  const {sheet,outputs,file,reviews}=saved;
  const {plan,parts,atlas}=sheet;
  const clips=saved.mode==='panels';
  const use=outputs.filter(o=>reviews.some(r=>r.cell===o.cell&&r.status==='keep'));
  if(!use.length||!file.pinned||use.some(c=>!c.pinned))throw new StudioError('Review the results. Keep and pin the items you want to export.',409);
  const files=use.map(version=>({path:clips?`panel-${version.cell}.mp4`:'sprites.png',version}));
  const frames=clips?parts.filter(f=>use.some(o=>o.cell===f.cell)):parts;
  const manifest={
    format:'gamebrain.frames.v1',mode:saved.mode,version:saved.version,title:saved.title,
    source:{sha256:file.sha256,credit:file.credit,rights:file.rights,...sheet.media},
    files:files.map(({path,version:f})=>({path,cell:f.cell,sha256:f.sha256,bytes:f.size})),
    convention:'Top left origin. Cells count from one in reading order. Sprite ranges include both cells. Video starts at frame zero and stops before the end.',
    fps:plan.fps,columns:plan.columns,rows:plan.rows,frames,
    ...(!clips&&{atlas,states:plan.states,key:plan.key,
      pivot:{x:atlas.cellWidth*plan.pivotX/100,y:atlas.cellHeight*plan.pivotY/100},checks:saved.report})
  };
  const documents={'frames.json':JSON.stringify(manifest,null,2)+'\n','Read me.txt':
    'Only the kept results are included. Check the original rights and credits in frames.json before sharing.\n'+
    (clips?'Panels are silent. Review framing, timing and effective resolution separately before editing them together.\n':
    'Open preview.html beside sprites.png for offline playback. Import project.godot with Godot 4, then press Play and Space to change states.\n'+
    'For another project, move sprites.png and animations.tres together and update the resource path. Use frames.json for other engine importers.\n'+
    'The edge comparison reports mean absolute channel differences. Check the full animation on device, including its pivot and silhouette.\n')};
  if(!clips)Object.assign(documents,godotKit(manifest),webKit(manifest));
  return {filename:clips?'gamebrain-panels.zip':'gamebrain-sprites.zip',timestamp:saved.created,documents,files};
}

export async function downloadSheet(response,libraryFiles,sheets,projectId,id,stamp,check){
  if(!libraryFiles)throw new StudioError('Open this sheet on the host with its Library.',409);
  const saved=sheets.ready(projectId,id,stamp);
  const pack=packageSheet(saved);
  for(const file of [saved.file,...pack.files.map(f=>f.version)])await libraryFiles.verify(file);
  return streamLibraryZip(response,libraryFiles,{...pack,recheck(){
    check();
    const now=packageSheet(sheets.ready(projectId,id,stamp));
    if(now.documents['frames.json']!==pack.documents['frames.json'])throw new StudioError('Review choices changed. Open the sheet again.',409);
  }});
}
