import * as T from './vendor/three.module.js';
import {surface} from './surface.mjs';

export function model(scene){
  const mat=new T.MeshLambertMaterial({vertexColors:true});
  const chunks=new Map();
  let faces=0;
  function sync(world,full=false){
    const keys=world.takeDirty();
    if(full){
      world.all();
      keys.splice(0,keys.length,...world.takeDirty());
    }
    let next=faces;
    const pending=[];
    for(const key of keys){
      const data=surface(world,key);
      next+=data.count-(chunks.get(key)?.userData.count??0);
      if(next>240000)throw new Error('Too many exposed faces. Try a smaller brush.');
      pending.push([key,data]);
    }
    if(next>160000)throw new Error('Simplify the set before adding more detail.');
    faces=next;
    for(const [key,{count,position,normal,color,index}] of pending){
      const old=chunks.get(key);
      if(old){
        scene.remove(old);old.geometry.dispose();chunks.delete(key);
      }
      if(!count)continue;
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.BufferAttribute(position,3));
      g.setAttribute('normal',new T.BufferAttribute(normal,3));
      g.setAttribute('color',new T.BufferAttribute(color,3,true));
      g.setIndex(new T.BufferAttribute(index,1));
      const mesh=new T.Mesh(g,mat);
      mesh.castShadow=mesh.receiveShadow=true;
      mesh.userData.count=count;
      scene.add(mesh);chunks.set(key,mesh);
    }
    return {chunks:keys.length,faces};
  }
  return {sync,faces:()=>faces};
}
