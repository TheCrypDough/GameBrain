import {glbWriter} from '../glb-writer.mjs';
import {surface} from '../blocks/surface.mjs';
import {side} from './track.mjs';

// Keep the terrain in independently editable chunks. A half-metre block
// leaves the actors and default stage cameras on the camp side of the trail.
export function islandSet({volume,points}){
  const doc={asset:{version:'2.0',generator:'GameBrain Level Studio'},scene:0,scenes:[{nodes:[]}],
    nodes:[],meshes:[],accessors:[],bufferViews:[],buffers:[{}],materials:[{
      name:'Island colours',pbrMetallicRoughness:{roughnessFactor:.86,metallicFactor:0}
    }]};
  const model=glbWriter(doc);
  let high=0;
  volume.all();
  for(const key of volume.takeDirty()){
    const {position,normal,color,index,count}=surface(volume,key);
    if(!count)continue;
    const p=Float32Array.from(position,(v,i)=>i%3===1?v*.5:(v-side/2)*.5);
    for(let i=1;i<p.length;i+=3)high=Math.max(high,p[i]);
    const name='Land '+(key%8)+' · '+(key>>3&7)+' · '+(key>>6);
    const primitive={material:0,attributes:{
      POSITION:model.accessor(p,3,34962,true),
      NORMAL:model.accessor(Float32Array.from(normal),3,34962),
      COLOR_0:model.accessor(Float32Array.from(color,v=>v/255),3,34962)
    },indices:model.accessor(index,1,34963)};
    model.node({name,mesh:doc.meshes.push({name,primitives:[primitive]})-1});
  }
  const camp=points[0];
  return {bytes:model.finish(),placement:{height:Math.round(high*100),x:-25,y:-camp.y*50+1,z:50*(side/2-camp.z-.5)}};
}
