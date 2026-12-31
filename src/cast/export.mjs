import { parentPort, workerData } from 'node:worker_threads';
import * as T from 'three';
import { writeGlb } from './write-glb.mjs';
import { makeCharacter, performance } from './model.mjs';

function portrait() {
  const rig = makeCharacter(T, workerData.look);
  return { scene: rig.base, clip: performance(T, rig, workerData.pose, workerData.voice) };
}
async function figure(){
  const {buildActor}=await import('../figure/mesh.mjs');
  const {action}=await import('../figure/action.mjs');
  const rig=buildActor(T,workerData.figure);
  if(workerData.game){
    const {moves,timing}=await import('../figure/recipe.mjs');
    const clips=Object.keys(moves).map(motion=>action(T,rig,{...workerData.figure,motion,travel:false},workerData.gesture));
    // Native quest close-ups direct these shapes on a second instance.
    // Keep them outside locomotion clips so playback cannot reset the face.
    if(workerData.facialRig)rig.expressionKeys();
    if(workerData.controller){
      // Store one unitless stride. Film Stage rescales the player to the
      // chosen height and discards these extras before a public export.
      const size=new T.Box3().setFromObject(rig.base).getSize(new T.Vector3());
      const {stride}=timing({...workerData.figure,motion:'walk'});
      rig.base.userData.gamebrainStride=stride/size.y;
    }
    return {scene:rig.base,clips};
  }
  return {scene:rig.base,clip:action(T,rig,workerData.figure,workerData.gesture)};
}
const { scene, clip, clips } = workerData.figure ? await figure() : workerData.shots
  ? (await import('./blocking-take.mjs')).blockingTake(workerData.shots)
  : portrait();
const exported = await writeGlb(scene, clips ?? [clip]);
parentPort.postMessage(exported, [exported]);
