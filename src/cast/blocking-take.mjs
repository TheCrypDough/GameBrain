import * as T from 'three';
import { aim, bridgeConsole, stageActor } from './blocking.mjs';
import { fps, endFrame, secondBell, rest } from './gust-motion.mjs';
import { harborSet } from './harbor-set.mjs';

// With no simulation or custom shader in the receiving editor, sample the
// secured hood where the wind and the jaw change direction. The moving seams
// use the same weights as the fabric. The toggles are fixed to the head.
function bakeHood({coat,hood},tracks) {
  const samples=[0,6,10,14,20,28,42,rest];
  const {shell,lining,seams}=coat;
  const parts=[shell,...seams];
  const snapshots=parts.map(()=>[]);
  const inner=[];
  for(const elapsed of samples) {
    hood(elapsed,true);
    // Cycles can shade back faces even on nominally one-sided materials.
    // Separate the lining by a little cloth thickness in every shape key.
    const {position,normal}=shell.geometry.attributes;
    const inside=position.clone();
    for (let i=0;i<inside.array.length;i++) inside.array[i]-=.009*normal.array[i];
    inner.push(inside);
    parts.forEach(({geometry},i)=>snapshots[i].push(geometry.attributes.position.clone()));
  }
  hood(0,true);
  // BackSide is a renderer setting. Interchange uses reversed faces instead.
  lining.geometry=shell.geometry.clone();
  lining.material.side=T.FrontSide;
  lining.geometry.deleteAttribute('color');
  lining.geometry.setAttribute('position',inner[0]);
  const indices=lining.geometry.index.array;
  for (let i=0;i<indices.length;i+=3) [indices[i],indices[i+1]]=[indices[i+1],indices[i]];
  lining.geometry.computeVertexNormals();
  parts.push(lining);
  snapshots.push(inner);
  const times=[0,...samples.map(frame=>(secondBell+frame)/fps),(endFrame-1)/fps];
  const weights=times.flatMap((_,row)=>samples.slice(1).map((_,index)=>
    Number(Math.min(row-1,samples.length-1)===index+1)));
  parts.forEach((mesh,i)=>{
    if(!mesh.name) mesh.name='Seam'+i;
    const {geometry}=mesh;
    geometry.morphTargetsRelative=false;
    geometry.morphAttributes.position=snapshots[i].slice(1);
    mesh.updateMorphTargets();
    tracks.push(new T.NumberKeyframeTrack(mesh.name+'.morphTargetInfluences',times,weights));
  });
}

// The film clock is a reference performance. An interactive host seeks
// the shared take from the turn mark when the player actually acts.
export function blockingTake(shots) {
  const scene=new T.Scene();
  const stage=stageActor(T);
  const {actor,eyes,pose}=stage;
  const aspect=16/9;
  const cameras=['film','play'].map(mode=>{
    const camera=new T.PerspectiveCamera(22,aspect,.1,70);
    camera.name=mode==='film'?'FilmCamera':'PlayCamera';
    return {camera,plan:shots[mode]};
  });
  const desk=bridgeConsole(T);
  desk.name='BridgeConsole';
  scene.add(actor.base,desk,harborSet(T),...cameras.map(({camera})=>camera));
  const tracks=[];
  bakeHood(stage,tracks);
  const times=Array.from({length:endFrame},(_,i)=>i/fps);
  const samples=[];
  function capture(node,property) {
    const values=[];
    const Track=property==='quaternion'?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack;
    samples.push({
      read:()=>values.push(...node[property].toArray()),
      track:()=>new Track(node.name+'.'+property,times,values)
    });
  }
  capture(actor.body,'position');
  capture(actor.body,'quaternion');
  capture(actor.head,'quaternion');
  for (const eye of actor.lids.children) capture(eye,'scale');
  for (const [mesh] of eyes) capture(mesh,'position');
  for (const {camera} of cameras) {
    capture(camera,'position');
    capture(camera,'quaternion');
  }
  function set(frame) {
    pose(aspect,frame,secondBell);
    for (const {camera,plan} of cameras) aim(camera,plan,actor,frame,secondBell);
  }
  for (let frame=0;frame<endFrame;frame++) {
    set(frame);
    for(const item of samples) item.read();
  }
  set(0);
  tracks.push(...samples.map(item=>item.track()));
  return {scene,clip:new T.AnimationClip('SecondBell',-1,tracks)};
}
