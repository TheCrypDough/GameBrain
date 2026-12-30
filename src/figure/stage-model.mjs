import * as T from '../cast/three.module.js';
import {modelPlacement} from './stage-blocking.mjs';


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
    if(failed)throw new Error('Check the model and its motion.');
    return modelPlacement(T,scene,animations,release);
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
    subject(avatar){return {...current.subject(avatar),monitor:current.pivot};},close
  };
}
