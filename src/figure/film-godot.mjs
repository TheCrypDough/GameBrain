import {landscapeRuntime} from '../landscape/runtime.mjs';
import {readFile} from 'node:fs/promises';

const source=async file=>(await readFile(new URL('film-kit/'+file,import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');
const vector=v=>'Vector3('+v.join(', ')+')';
const prefix=n=>'Stage'+String(n+1).padStart(2,'0');

// A stage is an editable scene, including its scenery, performers, prop,
// lights and first camera. Only generated numbers and file names enter
// scene syntax. Dialogue and creator text stay in JSON.
function stageFile(stage,index){
  const refs=new Map(),nodes=[];
  function instance(file){
    if(!refs.has(file))refs.set(file,'Model'+refs.size);
    return 'instance=ExtResource("'+refs.get(file)+'")';
  }
  if(stage.files.set)nodes.push(`[node name="Location" parent="." ${instance(stage.files.set)}]`);
  for(const actor of [...stage.cast,...(stage.prop?[stage.prop]:[])]){
    const node=actor.slot?'Actor'+actor.slot.toUpperCase():'Prop';
    const {x,y,z,yaw,offset,scale}=actor;
    nodes.push(`[node name="${node}" type="Node3D" parent="."]
position = ${vector([x,y,z])}
rotation = ${vector([0,yaw*Math.PI/180,0])}

[node name="Body" type="Node3D" parent="${node}"]
scale = ${vector([scale,scale,scale])}

[node name="Model" parent="${node}/Body" ${instance(actor.file)}]
position = ${vector(offset)}`);
  }
  const camera=stage.camera[0];
  nodes.push(`[node name="Lens" type="Camera3D" parent="."]
position = ${vector(camera.slice(0,3))}
quaternion = Quaternion(${camera.slice(3,7).join(', ')})
near = 0.04
far = 2600.0
fov = ${camera[7]}
current = true`);
  const sun=(name,hex,power,position,shadow)=>`[node name="${name}" type="DirectionalLight3D" parent="."]
rotation = ${vector(position)}
light_color = Color(${hex.slice(1).match(/../gu).map(c=>parseInt(c,16)/255).join(', ')}, 1)
light_energy = ${power}
shadow_enabled = ${shadow}
directional_shadow_max_distance = 36.0`;
  const {key,power,rim,edge}=stage.light;
  nodes.push(sun('Key',key,power*.395,[-.86,-.81,0],true),sun('Rim',rim,edge*.172,[-.67,2.57,0],false));
  for(const [i,p] of (stage.night?.lanterns??[]).entries()){
    nodes.push(`[node name="Lantern${i+1}" type="OmniLight3D" parent="."]
position = ${vector(p)}
light_color = Color(1, 0.627, 0.325, 1)
light_energy = 0.7
omni_range = 3.8`);
  }
  const models=Array.from(refs,([path,id])=>`[ext_resource type="PackedScene" path="res://${path}" id="${id}"]`);
  return `[gd_scene load_steps=${refs.size+2} format=3]

[ext_resource type="Script" path="res://Performance.gd" id="Action"]
${models.join('\n')}

[node name="${prefix(index)}" type="Node3D"]
script = ExtResource("Action")

${nodes.join('\n\n')}
`;
}

export async function godotFilm({film,files}){
  const documents={};
  if(film.scenes.some(scene=>scene.weather)){
    const weather=await landscapeRuntime();
    for(const name of ['Conditions.gd','Snow.gd','Snow.gdshader','sampler.gd','water.gdshader','water-surface.gdshaderinc'])
      documents['godot/'+name]=weather[name];
    for(const name of ['FilmWeather.gd','Foliage.gdshader'])documents['godot/'+name]=await source(name);
  }
  for(const name of ['project.godot','Film.tscn','Film.gd','Journey.gd','Performance.gd','Controls.gd'])
    documents['godot/'+name]=await source(name);
  for(const [index,scene] of film.scenes.entries())documents['godot/'+prefix(index)+'.tscn']=stageFile(scene,index);
  const json=JSON.stringify(film,null,2).replace(/\[\n\s*(-?[\d.]+(?:,\s*-?[\d.]+)*)\s*\]/gu,
    (_,row)=>'['+row.replace(/,\s*/gu,', ')+']');
  documents['godot/film.json']=json+'\n';
  for(const [path,data] of Object.entries(files))documents['godot/'+path]=data;
  documents['README.md']=await source('README.md');
  return documents;
}
