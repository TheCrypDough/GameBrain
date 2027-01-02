import * as T from 'three';
import { encodePng } from '../png.mjs';
import { glbWriter } from '../glb-writer.mjs';
import { degree,local,triangles } from './geometry.mjs';
import { compile } from './navigation.mjs';
import { finishes,tile } from './surface.mjs';
import { parts } from './shell.mjs';
import { meshes } from './mesh.mjs';

function builder(name){
  const data={asset:{version:'2.0',generator:'GameBrain Layout'},scene:0,scenes:[{name,nodes:[]}],
    nodes:[],meshes:[],materials:[],buffers:[{byteLength:0}],bufferViews:[],accessors:[]};
  return glbWriter(data);
}

function materials({data,append},quality,report){
  const textures=new Map();
  function map(name,bytes,size){
    const stride=size*4,pixels=Buffer.alloc((stride+1)*size);
    for(let i=0;i<size;i++)pixels.set(bytes.subarray(i*stride,i*stride+stride),i*(stride+1)+1);
    const png=encodePng(size,size,pixels,4);
    // Match the viewer's DataTexture row order, sRGB diffuse and linear normals.
    const source=(data.images??=[]).push({name,bufferView:append(png),mimeType:'image/png'})-1;
    const index=(data.textures??=[]).push({source})-1;
    report.maps.push({name,size,pngBytes:png.length});
    report.texturesBytes+=bytes.length;
    return {index};
  }
  return name=>{
    const [,kind,roughnessFactor,metallicFactor]=finishes[name];
    const pbr={roughnessFactor,metallicFactor},mat={name,pbrMetallicRoughness:pbr};
    if(name==='glass'){
      mat.alphaMode='BLEND';pbr.baseColorFactor=[1,1,1,.155];
    }
    if(name==='lamp')mat.emissiveFactor=new T.Color(0xffac35).toArray();
    if(kind!=='plain'&&quality!=='blockout'){
      if(!textures.has(kind)){
        const {size,d,normal}=tile(kind,quality==='full'?512:192);
        textures.set(kind,{color:map(kind,d,size),normal:quality==='full'?map(kind+'-normal',normal,size):undefined});
      }
      const slot=textures.get(kind);
      pbr.baseColorTexture=slot.color;
      if(slot.normal)mat.normalTexture=slot.normal;
    }
    return data.materials.push(mat)-1;
  };
}

export function objects(plan){
  const pivots=new Map();
  function add(name,kind,[x,n],base=0){pivots.set(name,{name,translation:[x,base,-n],extras:{kind}});}
  for(const f of plan.floors){
    const center=[0,1].map(i=>f.points.reduce((s,p)=>s+p[i],0)/f.points.length);
    add(f.id,'floor',center);
    if(f.roof)add('ceiling-'+f.id.slice(6),'ceiling',center,f.height);
  }
  for(const w of plan.walls){
    add(w.id,'wall',w.a.map((v,i)=>(v+w.b[i])/2));
    for(const o of w.openings)add(o.id,o.kind,local(w,o.center),o.sill);
  }
  for(const v of plan.props)add(v.id,v.kind,v.at);
  return pivots;
}

function visualParts(plan,quality){
  const shapes=parts(plan,quality);
  // The preview batches the slab, roof and its edge trims together. Give
  // the roof its own pivot so it can lift off without taking the floor.
  for(const s of shapes)if(s.id.startsWith('floor-')&&(s.base>0||s.xyz))
    s.id='ceiling-'+s.id.slice(6);
  return shapes;
}

export function solids(plan){
  const pivots=new Map(),items=[];
  function part(kind,owner,translation,shape){
    const id='proxy-'+kind+'-'+(items.length+1);
    pivots.set(id,{name:id,translation,extras:{kind,owner}});
    items.push({id,surface:'blockout',...shape});
  }
  for(const f of plan.floors){
    const shape={shape:'floor',points:f.points,faces:triangles(f.points)};
    part('floor',f.id,[0,0,0],{...shape,base:-.13,height:.13});
    if(f.roof)part('ceiling','ceiling-'+f.id.slice(6),[0,f.height,0],{...shape,base:f.height,height:.2});
  }
  for(const p of compile(plan).parts){
    const xyz=[p.center[0],p.base+p.height/2,-p.center[1]];
    part(p.kind,p.id,xyz,{shape:'box',size:[p.width,p.height,p.depth],xyz,rotation:[0,p.angle,0]});
  }
  return {pivots,items};
}

// Regroup only after the real mesh has been baked. No second build of the
// doorway or furnishing, and no baked scene offsets at the object pivot.
function primitive({accessor},group,spans,pivot,material,report){
  const vertices=spans.reduce((n,s)=>n+s.vertices,0);
  const corners=spans.reduce((n,s)=>n+s.count,0);
  const pos=new Float32Array(vertices*3),normal=new Float32Array(pos.length);
  const color=new Float32Array(pos.length),uv=new Float32Array(vertices*2);
  const index=new (vertices>=65535?Uint32Array:Uint16Array)(corners);
  let i=0,j=0;
  for(const s of spans){
    for(const [input,output,n] of [[group.pos,pos,3],[group.normal,normal,3],[group.color,color,3],[group.uv,uv,2]])
      output.set(input.subarray(n*s.begin,n*(s.begin+s.vertices)),n*i);
    for(let k=s.first;k<s.first+s.count;k++)index[j++]=group.index[k]-s.begin+i;
    i+=s.vertices;
  }
  for(let k=0;k<pos.length;k++)pos[k]-=pivot[k%3];
  report.triangles+=corners/3;
  report.vertices+=vertices;
  report.primitives++;
  const attributes={POSITION:accessor(pos,3,34962,true),NORMAL:accessor(normal,3,34962)};
  if(!report.collision)Object.assign(attributes,{COLOR_0:accessor(color,3,34962),TEXCOORD_0:accessor(uv,2,34962)});
  return {attributes,indices:accessor(index,1,34963),material};
}

function camera(doc,film){
  const {data,node,accessor}=doc;
  const frames=film.frames.length?film.frames:[film.start],first=frames[0];
  const view={aspectRatio:16/9,znear:.04,zfar:2200,yfov:2*Math.atan(Math.tan(first.horizontalFov*degree/2)*9/16)};
  data.cameras=[{name:'Walkthrough',type:'perspective',perspective:view}];
  const position=[],rotation=[],time=[];
  let prev;
  for(const [i,f] of frames.entries()){
    const q=new T.Quaternion().setFromEuler(new T.Euler(f.pitch*degree,-f.heading*degree,0,'YXZ'));
    if(prev&&prev.dot(q)<0)q.set(-q.x,-q.y,-q.z,-q.w);
    prev=q;
    position.push(...f.eye);rotation.push(...q.toArray());time.push(i/film.fps);
  }
  const id=node({name:'Walkthrough',camera:0,translation:first.eye,rotation:rotation.slice(0,4)});
  if(time.length===1)return;
  const track={name:'Walkthrough',channels:[],samplers:[]};
  const input=accessor(Float32Array.from(time),1,undefined,true);
  for(const [path,values,n] of [['translation',position,3],['rotation',rotation,4]]){
    const sampler=track.samplers.push({input,output:accessor(Float32Array.from(values),n),interpolation:'LINEAR'})-1;
    track.channels.push({sampler,target:{node:id,path}});
  }
  data.animations=[track];
}

export function layoutMesh(plan,quality,film){
  const parts=film?{items:visualParts(plan,quality),pivots:objects(plan)}:solids(plan);
  return assembleMesh(plan,quality,film,parts);
}

export function assembleMesh(plan,quality,film,{items,pivots}){
  const collision=!film;
  const doc=builder(collision?'Collision':'Layout'),{data,node}=doc;
  const report={collision,vertices:0,triangles:0,primitives:0,maps:[],texturesBytes:0};
  const slot=materials(doc,quality,report);
  const groups=meshes(T,plan,quality,items),perObject=new Map();
  for(const group of groups){
    const material=slot(group.name);
    if(collision)data.materials[material].doubleSided=true;
    const spans=new Map();
    for(const span of group.spans){
      if(!spans.has(span.id))spans.set(span.id,[]);
      spans.get(span.id).push(span);
    }
    for(const [id,cuts] of spans){
      const obj=pivots.get(id);
      if(!perObject.has(id))perObject.set(id,[]);
      perObject.get(id).push(primitive(doc,group,cuts,obj.translation,material,report));
    }
  }
  for(const [name,primitives] of perObject){
    const mesh=data.meshes.push({name,primitives})-1;
    node({...pivots.get(name),mesh});
  }
  report.objects=data.meshes.length;
  if(film)camera(doc,film);
  return {report,glb:doc.finish(),data};
}
