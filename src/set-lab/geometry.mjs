import {view,filmHeight} from './plan.mjs';

// Keep the beacon, bays and buildings separate for downstream arrangement.
// Merge faces with the same surface within each object to bound draw calls.
export function shapes(T,trial){
  const groups=new Map();
  for(const piece of trial.scene.parts){
    const {type,dim,at,rot,slot,zone,group}=piece;
    const key=group+' / '+slot;
    const original=type==='box'?new T.BoxGeometry(...dim):new T.CylinderGeometry(...dim);
    const mesh=original.toNonIndexed();
    original.dispose();
    mesh.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rot,'YXZ')));
    mesh.translate(...at);
    mesh.computeVertexNormals();
    if(!groups.has(key))groups.set(key,{group,zone,slot,position:[],normal:[]});
    const item=groups.get(key);
    item.position.push(...mesh.attributes.position.array);
    item.normal.push(...mesh.attributes.normal.array);
    mesh.dispose();
  }
  return [...groups.values()];
}

export function shot(T,trial,frame,far=false){
  const {at,yaw,pitch,lens}=view(trial,frame,far);
  const rotation=new T.Quaternion().setFromEuler(new T.Euler(pitch,yaw,0,'YXZ'));
  return {at,rotation,yfov:2*Math.atan(filmHeight/(2*lens))};
}
