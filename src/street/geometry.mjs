import { Matrix4,Quaternion,Vector3 } from 'three';
import { endianness } from 'node:os';
import { encodeGlbDocument } from '../glb-model.mjs';
import { encodePng } from '../png.mjs';
import { layout,camera,shots } from './plan.mjs';
import { atlasSize,density,finishes,trimSheet } from './mesh.mjs';
import { assemble } from './kit.mjs';

function atlas() {
  const stride=atlasSize*4, pixels=trimSheet();
  const data=Buffer.alloc((stride+1)*atlasSize);
  for(let y=0;y<atlasSize;y++)data.set(pixels.subarray(y*stride,(y+1)*stride),y*(stride+1)+1);
  return encodePng(atlasSize,atlasSize,data,4);
}

function material(name,lit=false) {
  return { name, doubleSided:true,
    pbrMetallicRoughness:{baseColorTexture:{index:0},metallicFactor:0,roughnessFactor:.84},
    ...(lit&&{extensions:{KHR_materials_unlit:{}}}) };
}

// Both the procedural DataTexture and glTF read row zero at v=0.
// The engine kit embeds the same pixels, vertex colours, UVs and normals.
function document(texture) {
  const data={asset:{version:'2.0',generator:'GameBrain Street set'},
    scene:0, scenes:[{name:'Market street',nodes:[]}], nodes:[], meshes:[], animations:[], cameras:[],
    extensionsUsed:['KHR_materials_unlit'], materials:[material('Market'),material('Lantern',true)],
    textures:[{source:0,sampler:0}], samplers:[{magFilter:9729,minFilter:9729,wrapS:10497,wrapT:33071}],
    images:[], buffers:[{byteLength:0}], bufferViews:[], accessors:[] };
  const chunks=[];
  let offset=0;
  function node(info,parent) {
    const i=data.nodes.push(info)-1;
    (parent===undefined?data.scenes[0].nodes:data.nodes[parent].children).push(i);
    return i;
  }
  function append(bytes,target) {
    const view=data.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length,target})-1;
    const pad=(4-bytes.length%4)%4;
    chunks.push(bytes,Buffer.alloc(pad));
    offset+=bytes.length+pad;
    return view;
  }
  function accessor(values,n,target,bounds=false) {
    let bytes=Buffer.from(values.buffer,values.byteOffset,values.byteLength);
    if(endianness()==='BE') {
      bytes=Buffer.from(bytes);
      if(values.BYTES_PER_ELEMENT===2)bytes.swap16(); else bytes.swap32();
    }
    const spec={bufferView:append(bytes,target),componentType:values instanceof Float32Array?5126:values instanceof Uint16Array?5123:5125,
      count:values.length/n,type:n===1?'SCALAR':'VEC'+n};
    if(bounds) {
      const min=Array(n).fill(Infinity),max=Array(n).fill(-Infinity);
      for(let i=0;i<values.length;i++){
        const k=i%n;
        min[k]=Math.min(min[k],values[i]);
        max[k]=Math.max(max[k],values[i]);
      }
      Object.assign(spec,{min,max});
    }
    return data.accessors.push(spec)-1;
  }
  data.images.push({name:'Market trims',bufferView:append(texture),mimeType:'image/png'});
  return { data,node,accessor,finish() {
    data.buffers[0].byteLength=offset;
    return encodeGlbDocument(data,Buffer.concat(chunks));
  }};
}

function addCameras(set,{data,node,accessor}) {
  const track={name:'MarketFilm',channels:[],samplers:[]};
  const up=new Vector3(0,1,0);
  for(const [index,shot] of shots.entries()){
    const times=[],locations=[],rots=[];
    for(let f=shot.start;f<shot.end;f++){
      const {eye,look}=camera(set,f);
      const mat=new Matrix4().lookAt(new Vector3(...eye),new Vector3(...look),up);
      const q=new Quaternion().setFromRotationMatrix(mat).normalize();
      const previous=rots.length&&new Quaternion().fromArray(rots,rots.length-4);
      if(previous&&previous.dot(q)<0) q.set(-q.x,-q.y,-q.z,-q.w);
      times.push(f/24);
      locations.push(...eye);
      rots.push(...q.toArray());
    }
    const name='Camera_0'+(index+1);
    data.cameras.push({name,type:'perspective',perspective:{aspectRatio:16/9,yfov:camera(set,shot.start).fov*Math.PI/180,
      znear:.055,zfar:710}});
    const id=node({name,camera:index,translation:locations.slice(0,3),rotation:rots.slice(0,4),extras:{...shot,fps:24}});
    const input=accessor(Float32Array.from(times),1,undefined,true);
    for(const [path,values,size] of [['translation',locations,3],['rotation',rots,4]]){
      const sampler=track.samplers.push({input,output:accessor(Float32Array.from(values),size),interpolation:'LINEAR'})-1;
      track.channels.push({sampler,target:{node:id,path}});
    }
  }
  data.animations.push(track);
}

export function streetGeometry(config) {
  const set=layout(config);
  const texture=atlas();
  const doc=document(texture);
  const {node,accessor,data}=doc;
  const report={triangles:0,vertices:0,materials:2,texture:{width:atlasSize,height:atlasSize,
    pixelsPerMetre:density,uncompressedBytes:atlasSize**2*4,pngBytes:texture.length,
    bands:finishes.map((name,i)=>({name,firstRow:i*atlasSize/8,rows:atlasSize/8,gutter:3}))},lots:[]};
  const shops=new Map();
  for(const lot of set.lots) {
    const translation=[lot.x,lot.y,32-lot.d];
    const footprint={width:lot.size,depth:lot.depth};
    const parent=node({name:'Shop_'+lot.id,translation,children:[],extras:{footprint,storeys:lot.floors}});
    const entry={id:lot.id,pivot:translation,triangles:0,meshes:0};
    report.lots.push(entry);
    shops.set(lot.id,{parent,entry});
  }
  const {items,glints}=assemble(set);
  report.lanterns=glints;
  for(const item of items){
    const {region,kind,name,lit}=item;
    const shop=shops.get(region);
    const pos=shop?item.pos.map((x,i)=>x-shop.entry.pivot[i%3]):item.pos;
    const primitive={attributes:{POSITION:accessor(pos,3,34962,true),NORMAL:accessor(item.normal,3,34962),
      COLOR_0:accessor(item.color,3,34962),TEXCOORD_0:accessor(item.uv,2,34962)},
      indices:accessor(item.indices,1,34963),material:Number(lit)};
    const mesh=data.meshes.push({name,primitives:[primitive]})-1;
    node({name,mesh,extras:{region,kind}},shop?.parent);
    const triangles=item.indices.length/3;
    if(shop){ shop.entry.triangles+=triangles; shop.entry.meshes++; }
    report.triangles+=triangles;
    report.vertices+=pos.length/3;
  }
  report.meshes=data.meshes.length;
  addCameras(set,doc);
  const model=doc.finish();
  return {model,texture,report};
}
