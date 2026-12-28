import * as T from '../cast/three.module.js';
import {exposure} from './stage-style.mjs';
import {fps} from './stage.mjs';

function release(scene){
  const objects=new Set();
  scene.traverse(node=>{
    if(node.skeleton)objects.add(node.skeleton);
    if(node.geometry)objects.add(node.geometry);
    if(node.material)for(const material of [node.material].flat()){
      objects.add(material);
      for(const entry of Object.values(material))if(entry?.isTexture)objects.add(entry);
    }
  });
  const images=new Set();
  for(const entry of objects){
    if(entry.isTexture&&entry.image)images.add(entry.image);
    entry.dispose();
  }
  for(const image of images)image.close?.();
}

async function decode(url,signal){
  const response=await fetch(url,{redirect:'error',signal});
  if(!response.ok)throw new Error('Check the model in the Library.');
  const [{GLTFLoader},data]=await Promise.all([import('/figure/GLTFLoader.js'),response.arrayBuffer()]);
  signal.throwIfAborted();
  let failed=false;
  const manager=new T.LoadingManager();
  manager.onError=()=>{failed=true;};
  manager.setURLModifier(path=>{
    if(path.startsWith('blob:'))return path;
    throw new Error('Use a GLB with its textures inside.');
  });
  const {scene,animations}=await new GLTFLoader(manager).parseAsync(data,'');
  try{
    signal.throwIfAborted();
    scene.updateMatrixWorld(true);
    const bounds=new T.Box3().setFromObject(scene,true);
    const centre=bounds.getCenter(new T.Vector3());
    const height=bounds.max.y-bounds.min.y;
    if(failed||![...centre,height].every(Number.isFinite)||height<=1e-6||
      animations.some(clip=>!clip.validate()||!Number.isFinite(clip.duration)))throw new Error('Check the model and its motion.');
    const pivot=new T.Group(),origin=new T.Group();
    pivot.add(origin);origin.add(scene);
    origin.position.set(-centre.x,-bounds.min.y,-centre.z);
    const aim=scene.getObjectByName('AimPoint');
    const reference=aim?.getWorldPosition(new T.Vector3());
    const rest=new T.Vector3(),face=new T.Vector3();
    const mixer=new T.AnimationMixer(scene);
    const info=animations.map((action,i)=>({number:i+1,frames:Math.ceil(action.duration*fps),head:!!aim}));
    let active,shadow;
    function place(n,piece,step){
      const {x,y,z,speed,delay,motion}=piece;
      pivot.scale.setScalar(piece.height/(100*height));
      pivot.position.set(x/100,y/100,z/100);
      pivot.rotation.y=piece.yaw*Math.PI/180;
      if(shadow!==piece.shadow){
        shadow=piece.shadow;
        scene.traverse(node=>{if(node.isMesh){node.castShadow=shadow;node.receiveShadow=true;}});
      }
      if(active!==motion){
        mixer.stopAllAction();
        active=motion;
      }
      if(!active)return;
      const clip=animations[active-1];
      if(!clip)throw new Error('Missing model action.');
      const t=Math.max(0,exposure(n,{delay},step)-delay)*speed/(100*fps);
      const time=piece.repeat&&clip.duration?t%clip.duration:Math.min(t,clip.duration);
      // Restart sampling on each seek, including jumps out of an end hold.
      const action=mixer.clipAction(clip).reset().setLoop(T.LoopOnce,1);
      action.clampWhenFinished=true;
      action.play();
      mixer.setTime(time);
    }
    function subject({eyes,height:cm,track}){
      const top=cm/100;
      face.copy(pivot.position);
      face.y+=top*eyes/100;
      // Preserve the creator's eye line. A rig's head bone may be at
      // the neck. Only add its change in position since the rest pose.
      if(track&&aim){
        rest.copy(reference);
        pivot.localToWorld(rest);
        aim.getWorldPosition(delta);
        face.add(delta.sub(rest));
      }
      return {face,top,headRadius:top*.126};
    }
    const delta=new T.Vector3();
    return {pivot,info,place,subject,close(){
      mixer.stopAllAction();mixer.uncacheRoot(scene);
      pivot.removeFromParent();release(scene);
    }};
  }catch(e){release(scene);throw e;}
}

export function modelSlot(scene){
  let current,pending;
  function close(){
    pending?.abort();pending=null;
    current?.close();current=null;
  }
  return {
    async load(url){
      close();
      if(!url)return [];
      const task=new AbortController();
      pending=task;
      const model=await decode(url,task.signal);
      if(task.signal.aborted){model.close();return [];}
      current=model;pending=null;scene.add(model.pivot);
      return model.info;
    },
    place(n,piece,step){
      if(piece&&!current)throw new Error('Load the pinned model first.');
      if(current)current.pivot.visible=!!piece;
      if(piece)current.place(n,piece,step);
    },
    subject(avatar){return current.subject(avatar);},close
  };
}
