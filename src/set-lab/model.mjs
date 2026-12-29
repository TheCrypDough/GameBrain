import * as T from 'three';
import {glbWriter} from '../glb-writer.mjs';
import {rehearse,frames,fps} from './plan.mjs';
import {shapes,shot} from './geometry.mjs';

function addCamera({node,accessor,data},trial){
  const first=shot(T,trial,0);
  data.cameras=[{name:'Rehearsal',type:'perspective',perspective:{aspectRatio:16/9,znear:.025,zfar:260,yfov:first.yfov}}];
  const id=node({name:'Rehearsal',camera:0,translation:first.at,rotation:first.rotation.toArray()});
  if(trial.key==='platefit')return;
  const time=[],translation=[],rotations=[];
  let last;
  for(let i=0;i<=frames;i++){
    const {at,rotation:q}=shot(T,trial,i);
    if(last&&last.dot(q)<0)q.set(-q.x,-q.y,-q.z,-q.w);
    last=q;
    time.push(i/fps);
    translation.push(...at);
    rotations.push(...q.toArray());
  }
  const track={name:'Set rehearsal',channels:[],samplers:[]};
  const input=accessor(Float32Array.from(time),1,undefined,true);
  for(const [path,vector,n] of [['translation',translation,3],['rotation',rotations,4]]){
    const sampler=track.samplers.push({input,output:accessor(Float32Array.from(vector),n),interpolation:'LINEAR'})-1;
    track.channels.push({sampler,target:{node:id,path}});
  }
  data.animations=[track];
}

export function setGlb(key,settings){
  const trial=rehearse(key,settings);
  const doc=glbWriter({
    asset:{version:'2.0',generator:'GameBrain Set Lab'},
    extras:{gamebrainSet:{edition:1,key,settings:trial.settings}},
    scene:0,scenes:[{name:'Set',nodes:[]}],nodes:[],meshes:[],materials:[],
    buffers:[{byteLength:0}],bufferViews:[],accessors:[]
  });
  const {data,node,accessor}=doc;
  const groups=new Map(),materials=new Map();
  for(const {group,slot,position,normal} of shapes(T,trial)){
    if(!materials.has(slot)){
      const [hex,roughnessFactor,metallicFactor,emit]=trial.scene.slots[slot];
      const rgb=color=>new T.Color(color).toArray();
      const index=data.materials.push({name:slot,
        pbrMetallicRoughness:{baseColorFactor:[...rgb(hex),1],roughnessFactor,metallicFactor},
        ...(emit?{emissiveFactor:rgb(emit)}:{})})-1;
      materials.set(slot,index);
    }
    if(!groups.has(group))groups.set(group,{primitives:[],pivot:trial.scene.pivots[group]});
    const target=groups.get(group);
    const local=Float32Array.from(position,(v,i)=>v-target.pivot[i%3]);
    target.primitives.push({attributes:{POSITION:accessor(local,3,34962,true),
      NORMAL:accessor(Float32Array.from(normal),3,34962)},material:materials.get(slot)});
  }
  for(const [name,{primitives,pivot}] of groups){
    const mesh=data.meshes.push({name,primitives})-1;
    node({name,translation:pivot,mesh});
  }
  addCamera(doc,trial);
  return doc.finish();
}
