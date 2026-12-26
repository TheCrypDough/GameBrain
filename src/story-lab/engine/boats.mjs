import * as T from 'three';
import {glbWriter} from '../../glb-writer.mjs';
import {vessel} from '../../rooms/tide-vessel.mjs';

// The ship at sea and the clock miniature share a single editable asset.
// Reuse the browser meshes, including the two separately lit materials.
export function vesselFile(ferry){
  const name=ferry?'Ferry':'School';
  const body=vessel(T,ferry);
  const doc=glbWriter({asset:{version:'2.0',generator:'GameBrain'},scene:0,scenes:[{name,nodes:[]}],
    nodes:[],meshes:[],materials:[
      {name:'Paint',pbrMetallicRoughness:{metallicFactor:.08,roughnessFactor:.62}},
      {name:'Lights',pbrMetallicRoughness:{metallicFactor:0},extensions:{KHR_materials_unlit:{}}}
    ],extensionsUsed:['KHR_materials_unlit'],buffers:[{byteLength:0}],bufferViews:[],accessors:[]});
  const primitives=body.children.map(({geometry,material},i)=>{
    const read=key=>{
      const a=geometry.getAttribute(key),list=new Float32Array(3*a.count);
      for(let n=0;n<a.count;n++){
        list[n*3]=a.getX(n);
        list[n*3+1]=a.getY(n);
        list[n*3+2]=a.getZ(n);
      }
      return doc.accessor(list,3,34962,key==='position');
    };
    const attributes={POSITION:read('position'),NORMAL:read('normal'),COLOR_0:read('color')};
    geometry.dispose();
    material.dispose();
    return {attributes,material:i};
  });
  doc.data.meshes.push({name,primitives});
  doc.node({name,mesh:0});
  return doc.finish();
}
