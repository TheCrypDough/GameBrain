import {BoxGeometry,SphereGeometry,CylinderGeometry,ConeGeometry,Color} from 'three';
import {glbWriter} from '../glb-writer.mjs';

const block=new BoxGeometry(),ball=new SphereGeometry(.5,12,8);
const drum=new CylinderGeometry(.5,.5,1,12),peak=new ConeGeometry(.5,1,8);
const shapes={block,ball,drum,peak};

// Group the small parts by function and material for an editable model
// with a bounded draw count. Source grid coordinates become Y-up metres.
export function sculpt(scale,cx,cz){
  const doc={asset:{version:'2.0',generator:'GameBrain Level Studio'},scene:0,scenes:[{nodes:[]}],
    nodes:[],meshes:[],accessors:[],bufferViews:[],buffers:[{}],materials:[]};
  const glb=glbWriter(doc),colors=new Map(),groups=new Map();
  let lower=Infinity,upper=-Infinity;
  function material(color,light){
    const key=color+light;
    if(!colors.has(key)){
      const rgb=new Color(color).toArray();
      colors.set(key,doc.materials.push({name:(light?'Lamp ':'Finish ')+color,
        pbrMetallicRoughness:{baseColorFactor:[...rgb,1],roughnessFactor:.73,metallicFactor:.04},
        ...(light&&{emissiveFactor:rgb.map(value=>value*.36)})})-1);
    }
    return colors.get(key);
  }
  function add(name,shape,color,x,z,y,w,d,h,light=false){
    const id=material(color,light);
    if(!groups.has(name))groups.set(name,new Map());
    const set=groups.get(name);
    if(!set.has(id))set.set(id,{positions:[],normals:[],indices:[]});
    const {positions,normals,indices}=set.get(id);
    const {attributes:{position:p,normal:n},index}=shapes[shape];
    const base=positions.length/3;
    for(let i=0;i<p.count;i++){
      const v=(y+h*p.getY(i))*scale;
      positions.push((x-cx+w*p.getX(i))*scale,v,(z-cz+d*p.getZ(i))*scale);
      lower=Math.min(lower,v);upper=Math.max(upper,v);
      const a=n.getX(i)/w,b=n.getY(i)/h,c=n.getZ(i)/d,len=Math.hypot(a,b,c)||1;
      normals.push(a/len,b/len,c/len);
    }
    for(let i=0;i<index.count;i++)indices.push(index.getX(i)+base);
  }
  function finish(){
    for(const [name,set] of groups){
      const primitives=[...set].map(([material,{positions,normals,indices}])=>({
        attributes:{POSITION:glb.accessor(new Float32Array(positions),3,34962,true),
          NORMAL:glb.accessor(new Float32Array(normals),3,34962)},
        indices:glb.accessor(new Uint32Array(indices),1,34963),material
      }));
      glb.node({name,mesh:doc.meshes.push({name,primitives})-1});
    }
    return {bytes:glb.finish(),height:Math.round(100*(upper-lower)),floor:Math.round(100*lower)};
  }
  return {add,finish};
}
