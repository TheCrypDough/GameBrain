import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {addPlayerAndroidPreset} from '../../player-android.mjs';
import {layoutProject} from '../../rooms/package.mjs';
import {sample} from '../../rooms/transfer.mjs';
import {shotPaths,markAt} from '../../rooms/story-path.mjs';
import {boatPose,tideAt} from '../../rooms/tide-time.mjs';
import {publicScene} from '../scene.mjs';
import {fps} from '../rehearsal.mjs';
import {filmPlan,filmCaptions,sequencePlan} from '../film.mjs';
import {vesselFile} from './boats.mjs';

function sequence({scene:source,location:{set}}){
  const scene=publicScene(source),paths=shotPaths(set);
  const frame=(index,branch)=>{
    const camera=sample(markAt(paths,scene,index,branch));
    if(set.event!=='ferries')return {camera};
    const time=tideAt({scene,frame:index,branch});
    return {camera,boats:{left:boatPose(time.ferry,time,-1),right:boatPose(time.school,time,1)}};
  };
  const side=key=>Array.from({length:scene.reaction+scene.payoff},(_,i)=>frame(scene.handoff+i,key));
  const opening=Array.from({length:scene.handoff},(_,i)=>frame(i,null));
  return {scene,coast:set.coast,frame,opening,side};
}

export function cutData(take){
  const {scene,coast,frame,opening,side}=sequence(take);
  return {format:'gamebrain.scene.v1',scene,fps,coast,control:frame(scene.handoff,null),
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
async function setFiles({plan,light},track,build){
  const frames=track.map(f=>f.camera);
  const files=await build({plan,quality:'full',time:light,directedFilm:{fps,start:frames[0],frames}});
  if(track[0].boats){
    files['ferry.glb']=vesselFile(true);
    files['school.glb']=vesselFile(false);
  }
  return files;
}

// A film needs the selected route only. Keep even the intermediate files
// free of the other outcome, the chapter and all direction or review notes.
export async function filmSource(take,build){
  const film=filmPlan(take.scene);
  const {coast,opening,side}=sequence(take);
  const track=[...opening,...side(film.branch)];
  const files=await setFiles(take.location.set,track,build);
  const boats=track[0].boats&&track.map(f=>f.boats);
  const cut={coast,starts:film.shots.map(s=>s.start),boats};
  return {...files,'cut.json':JSON.stringify(cut),'Film.vtt':filmCaptions(film)};
}

// Keep each camera, lighting rig and animation on its own local clock.
// Only the edit and the audience captions use the combined frame numbers.
export async function routeSource(takes,build,recheck){
  const cut=sequencePlan(takes.map(take=>filmPlan(take.scene)));
  const first=await filmSource(takes[0],build);
  recheck();
  if(takes[1]){
    const follow=await filmSource(takes[1],build);
    recheck();
    for(const name of ['cut.json','layout.json','layout.glb','collision.glb'])
      first[name.replace('.','2.')]=follow[name];
    for(const name of ['ferry.glb','school.glb'])if(follow[name])first[name]=follow[name];
  }
  first['Film.vtt']=filmCaptions(cut);
  first['edit.json']=JSON.stringify({durations:cut.segments.map(s=>s.frames),
    captions:cut.shots.map(({start,end,line,clue})=>({start,end,text:[line,clue].filter(Boolean).join('\n')}))});
  return first;
}

// All three editable 3D editor projects use the exact same per-frame camera
// samples and proxy geometry. Only the editor code around them changes.
export async function stageSource(take,build){
  const cut=cutData(take);
  const files=await setFiles(take.location.set,[...cut.shots.opening,...cut.shots[cut.scene.film]],build);
  return {...files,'story.json':JSON.stringify(cut)+'\n'};
}

// Linked exports use fixed names. The editor gets a scene file with the
// matching visual, collision proxy and camera data for each reachable set.
function roomFile(index){
  const name=index||'';
  return `[gd_scene load_steps=4 format=3]

[ext_resource type="Script" path="res://room.gd" id="1_room"]
[ext_resource type="PackedScene" path="res://layout${name}.glb" id="2_set"]
[ext_resource type="PackedScene" path="res://collision${name}.glb" id="3_collision"]

[node name="Room${index}" type="Node3D"]
script = ExtResource("1_room")
layout_file = "res://layout${name}.json"
story_file = "res://story${name}.json"
collision_source = ExtResource("3_collision")

[node name="Set" parent="." instance=ExtResource("2_set")]
`;
}

async function addStoryRooms(bundle,{takes,next},build){
  bundle['layout.tscn']=`[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://story.gd" id="1_story"]

[node name="Story" type="Node"]
script = ExtResource("1_story")
`;
  bundle['story.gd']=await installed('linked/story.gd');
  bundle['room.gd']=await installed('linked/room.gd');
  bundle['smoke.gd']=await installed('linked/smoke.gd');
  bundle['README.md']=await installed('linked/README.md');
  bundle['gamebrain-godot.json']=JSON.stringify({smokeScript:'smoke.gd',startupMarker:'GameBrain linked story ready.'})+'\n';
  bundle['routes.json']=JSON.stringify({format:'gamebrain.paths.v1',rooms:takes.length,next},null,2)+'\n';
  for(const i of takes.keys())bundle['room'+i+'.tscn']=roomFile(i);
  await addLaterSets(bundle,{takes},build);
}

// Native downloads share the same room order, geometry, camera samples and
// vessel models. Each editor selects the files it needs under fixed names.
async function addLaterSets(bundle,{takes},build){
  for(const [i,take] of takes.entries()){
    if(!i)continue;
    const plan=await stageSource(take,build);
    for(const file of ['story.json','layout.json','collision.glb','layout.glb']){
      bundle[file.replace('.',i+'.')]=plan[file];
    }
    if(plan['ferry.glb']){
      bundle['ferry.glb']=plan['ferry.glb'];
      bundle['school.glb']=plan['school.glb'];
    }
  }
}

export async function stageFiles(take,build,linked){
  const files=await stageSource(take,build);
  if(linked)await addLaterSets(files,linked,build);
  return files;
}

export async function sceneProject(take,build,linked){
  const files=await stageSource(take,build);
  const bundle={...files,
    'project.godot':layoutProject.replace('Walkthrough','Playable scene'),
    'layout.tscn':sceneFile,'layout.gd':await installed('../../rooms/layout.gd'),
    'scene.gd':await installed('scene.gd'),'coast.gd':await installed('coast.gd'),
    'water.gdshader':await installed('water.gdshader'),
    'gamebrain-godot.json':JSON.stringify({smokeScript:'smoke.gd',startupMarker:'GameBrain scene ready.'})+'\n',
    'smoke.gd':await installed('smoke.gd'),
    'export_presets.cfg':(await installed('../../story-godot/export_presets.cfg')).replaceAll('include_filter="story.json"','include_filter="story.json,layout.json"'),
    'README.md':await installed('README.md')};
  if(linked)await addStoryRooms(bundle,linked,build);
  const media=Object.keys(bundle).filter(name=>/^(?:story|layout)\d?\.json$|^routes\.json$/u.test(name));
  const include=media.join(',');
  const digest=createHash('sha256');
  if(linked){
    for(const key of media)digest.update(bundle[key]);
    bundle['export_presets.cfg']=bundle['export_presets.cfg'].replaceAll('"story.json,layout.json"','"'+include+'"');
  }else digest.update(bundle['story.json']).update(files['layout.json']);
  const identity=digest.digest('hex');
  addPlayerAndroidPreset(bundle,identity,'story');
  bundle['export_presets.cfg']=bundle['export_presets.cfg'].toString('utf8')+`

[preset.3]

name="Web"
platform="Web"
runnable=true
dedicated_server=false
export_filter="all_resources"
include_filter="${linked?include:'story.json,layout.json'}"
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
