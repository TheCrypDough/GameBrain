import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {addPlayerAndroidPreset} from '../../player-android.mjs';
import {layoutProject} from '../../rooms/package.mjs';
import {sample} from '../../rooms/transfer.mjs';
import {shotPaths,markAt} from '../../rooms/story-path.mjs';
import {boatPose,tideAt} from '../../rooms/tide-time.mjs';
import {publicScene} from '../scene.mjs';
import {fps} from '../rehearsal.mjs';
import {vesselFile} from './boats.mjs';

export function cutData({scene:source,location:{set}}){
  const scene=publicScene(source),paths=shotPaths(set);
  const frame=(index,branch)=>{
    const camera=sample(markAt(paths,scene,index,branch));
    if(set.event!=='ferries')return {camera};
    const time=tideAt({scene,frame:index,branch});
    return {camera,boats:{left:boatPose(time.ferry,time,-1),right:boatPose(time.school,time,1)}};
  };
  const side=key=>Array.from({length:scene.reaction+scene.payoff},(_,i)=>frame(scene.handoff+i,key));
  const opening=Array.from({length:scene.handoff},(_,i)=>frame(i,null));
  return {format:'gamebrain.scene.v1',scene,fps,coast:set.coast,control:frame(scene.handoff,null),
    shots:{opening,left:side('left'),right:side('right')}};
}

const sceneFile=`[gd_scene load_steps=3 format=3]

[ext_resource type="Script" path="res://scene.gd" id="1_cut"]
[ext_resource type="PackedScene" path="res://layout.glb" id="2_set"]

[node name="Story" type="Node3D"]
script = ExtResource("1_cut")

[node name="Set" parent="." instance=ExtResource("2_set")]
`;
const installed=async name=>(await readFile(new URL(name,import.meta.url),'utf8')).replaceAll('\r\n','\n');

// Use only the set frozen into the approved take. Never reopen a working
// layout, follow an external path or interpolate creator text into code.
export async function sceneProject(take,build){
  const cut=cutData(take);
  const frames=[...cut.shots.opening,...cut.shots[cut.scene.film]].map(f=>f.camera);
  const {plan,light}=take.location.set;
  const files=await build({plan,quality:'full',time:light,directedFilm:{fps,start:frames[0],frames}});
  if(cut.control.boats){
    files['ferry.glb']=vesselFile(true);
    files['school.glb']=vesselFile(false);
  }
  const bundle={...files,'story.json':JSON.stringify(cut)+'\n',
    'project.godot':layoutProject.replace('Walkthrough','Playable scene'),
    'layout.tscn':sceneFile,'layout.gd':await installed('../../rooms/layout.gd'),
    'scene.gd':await installed('scene.gd'),'coast.gd':await installed('coast.gd'),
    'water.gdshader':await installed('water.gdshader'),
    'gamebrain-godot.json':JSON.stringify({smokeScript:'smoke.gd',startupMarker:'GameBrain scene ready.'})+'\n',
    'smoke.gd':await installed('smoke.gd'),
    'export_presets.cfg':(await installed('../../story-godot/export_presets.cfg')).replaceAll('include_filter="story.json"','include_filter="story.json,layout.json"'),
    'README.md':await installed('README.md')};
  const identity=createHash('sha256').update(bundle['story.json']).update(files['layout.json']).digest('hex');
  addPlayerAndroidPreset(bundle,identity,'story');
  bundle['export_presets.cfg']=bundle['export_presets.cfg'].toString('utf8')+`

[preset.3]

name="Web"
platform="Web"
runnable=true
dedicated_server=false
export_filter="all_resources"
include_filter="story.json,layout.json"
exclude_filter="smoke.gd"
encrypt_pck=false
encrypt_directory=false

[preset.3.options]

variant/thread_support=false
variant/extensions_support=false
progressive_web_app/enabled=false
`;
  return bundle;
}
