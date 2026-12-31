import {encodeGlbDocument,readGlbDocument} from '../glb-model.mjs';
import {sceneModels} from './stage.mjs';
import {dimensions} from '../motion/artwork.mjs';
import {StudioError} from '../studio-fields.mjs';

const MiB=1024*1024;
export const maxStageModel=32*MiB;
const problem=()=>new StudioError('Choose a self-contained GLB under 32 MiB with regular triangle meshes and embedded PNG or JPEG textures. Export without compression.',409);

function check(ok){
  if(!ok)throw problem();
}
function integer(value,min,max){
  check(Number.isSafeInteger(value)&&value>=min&&value<=max);
  return value;
}
function list(array,max,min=0){
  check(Array.isArray(array));
  integer(array.length,min,max);
  return array;
}
function at(values,index){
  return values[integer(index,0,values.length-1)];
}

// Strip names, private exporter notes and optional extensions before Three
// sees the file. Reject external resources, required extensions we can't
// render, and references to custom binary codecs.
const supported=['KHR_materials_unlit','KHR_texture_transform'];
function clean(value,depth=0){
  check(depth<24);
  if(!value||typeof value!=='object')return;
  delete value.extras;
  delete value.name;
  check(!Object.hasOwn(value,'uri')&&!Object.hasOwn(value,'__proto__')&&!Object.hasOwn(value,'constructor'));
  if(value.extensions){
    for(const key of Object.keys(value.extensions))if(!supported.includes(key))delete value.extensions[key];
  }
  for(const key of Object.keys(value))clean(value[key],depth+1);
}

function readBuffers(m,bin){
  const slices=list(m.bufferViews,8192,1).map(v=>{
    check(v.buffer===0);
    const start=integer(v.byteOffset??0,0,bin.length);
    const size=integer(v.byteLength,1,bin.length-start);
    if(v.byteStride!==undefined)check(integer(v.byteStride,4,252)%4===0);
    return bin.subarray(start,start+size);
  });
  let memory=0;
  const accessors=list(m.accessors,8192,1).map(a=>{
    const view=at(m.bufferViews,a.bufferView);
    const size={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}[a.componentType];
    const width={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[a.type]*size;
    check(Number.isInteger(a.componentType)&&typeof a.type==='string'&&Number.isFinite(width)&&!a.sparse);
    const count=integer(a.count,1,3000000);
    const offset=integer(a.byteOffset??0,0,view.byteLength);
    const stride=view.byteStride??width;
    check(stride>=width&&offset%size===0&&offset+(count-1)*stride+width<=view.byteLength);
    // An interleaved view can be shared. Bound the actual slice cost too.
    memory+=count*width;
    check(memory<=80*MiB);
    return a;
  });
  check(slices.reduce((n,s)=>n+s.length,0)<=64*MiB);
  let pixels=0;
  const images=list(m.images??[],64).map(image=>{
    const data=at(slices,image.bufferView);
    const png=image.mimeType==='image/png';
    check(png?data.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&data.toString('latin1',12,16)==='IHDR':
      image.mimeType==='image/jpeg'&&data.readUInt16BE(0)===0xffd8);
    const [w,h]=dimensions(data,image.mimeType)??[];
    check(w&&h&&w<=4096&&h<=4096);
    return w*h;
  });
  for(const texture of list(m.textures??[],64)){
    pixels+=at(images,texture.source);
    check(pixels<=16777216);
  }
  list(m.materials??[],512);
  return {accessors,slices};
}

function readScene(m,accessors){
  const meshes=list(m.meshes,1024,1).map(mesh=>{
    let faces=0,points=0;
    for(const p of list(mesh.primitives,256,1)){
      check((p.mode??4)===4);
      const positions=at(accessors,p.attributes.POSITION);
      check(positions.type==='VEC3');
      const corners=p.indices===undefined?positions:at(accessors,p.indices);
      check(corners.count%3===0);
      if(p.indices!==undefined)check(corners.type==='SCALAR'&&[5121,5123,5125].includes(corners.componentType));
      for(const attrs of [p.attributes,...list(p.targets??[],32)]){
        check(Object.keys(attrs).length<=16);
        for(const [key,id] of Object.entries(attrs)){
          check(/^(?:POSITION|NORMAL|TANGENT|(?:COLOR|TEXCOORD|WEIGHTS|JOINTS)_[0-7]|_[A-Z0-9_]+)$/u.test(key));
          check(at(accessors,id).count===positions.count);
        }
        points+=positions.count;
      }
      if(p.material!==undefined)at(m.materials,p.material);
      faces+=corners.count/3;
    }
    return {faces,points,calls:mesh.primitives.length};
  });
  const scene=at(list(m.scenes,64,1),m.scene??0);
  m.scenes=[scene];m.scene=0;
  const nodes=list(m.nodes,4096,1);
  const seen=new Set();
  let faces=0,points=0,calls=0;
  function visit(index,depth){
    check(depth<128&&!seen.has(index));
    const node=at(nodes,index);
    seen.add(index);
    node.name='Part'+index;
    delete node.camera;
    if(node.mesh!==undefined){
      const stats=at(meshes,node.mesh);
      faces+=stats.faces;points+=stats.points;calls+=stats.calls;
    }
    for(const child of list(node.children??[],4096))visit(child,depth+1);
  }
  for(const index of list(scene.nodes,4096,1))visit(index,0);
  check(faces>0&&faces<=600000&&points<=2500000&&calls<=1024);
  // Leave inert indices in place. No unused hierarchy reaches the loader.
  m.nodes=nodes.map((node,i)=>seen.has(i)?node:{});
  delete m.cameras;
  for(const skin of list(m.skins??[],64)){
    for(const i of list(skin.joints,512,1))check(seen.has(i));
    if(skin.inverseBindMatrices!==undefined){
      const matrices=at(accessors,skin.inverseBindMatrices);
      check(matrices.type==='MAT4'&&matrices.componentType===5126&&matrices.count===skin.joints.length);
    }
  }
  for(const i of seen)if(nodes[i].skin!==undefined)at(m.skins,nodes[i].skin);
  return seen;
}

function readClips(m,{accessors,slices},seen){
  let keys=0,tracks=0;
  const durations=[];
  const clips=list(m.animations??[],64);
  for(const [i,clip] of clips.entries()){
    clip.name='Action '+(i+1);
    durations.push(0);
    list(clip.samplers,2048,1);
    for(const channel of list(clip.channels,2048,1)){
      const {node,path}=channel.target;
      check(seen.has(node)&&['rotation','translation','scale','weights'].includes(path));
      const sample=at(clip.samplers,channel.sampler);
      check(['LINEAR','STEP','CUBICSPLINE'].includes(sample.interpolation??'LINEAR'));
      const input=at(accessors,sample.input),output=at(accessors,sample.output);
      keys+=input.count;tracks++;
      check(keys<=500000&&tracks<=8192&&input.componentType===5126&&input.type==='SCALAR'&&!input.normalized);
      const count=input.count*(sample.interpolation==='CUBICSPLINE'?3:1);
      const multiple=path==='weights'?output.count/count:1;
      integer(multiple,1,32);
      check(output.type===(path==='rotation'?'VEC4':path==='weights'?'SCALAR':'VEC3')&&output.count===count*multiple);
      const data=slices[input.bufferView],step=m.bufferViews[input.bufferView].byteStride??4;
      let last=-1;
      for(let j=0;j<input.count;j++){
        const t=data.readFloatLE((input.byteOffset??0)+j*step);
        check(t>=0&&t>last&&t<=3600);
        last=t;
        if(t>durations[i])durations[i]=t;
      }
    }
  }
  return durations;
}

// Only the deliberately pinned six-move player has this layout. Never
// trust arbitrary animation labels or copy unreviewed model metadata.
const controls=['still','walk','run','jump','greet','guard'];
function playerStride(m){
  check(m.animations?.length===controls.length&&controls.every((name,i)=>m.animations[i].name===name));
  const steps=m.nodes.filter(n=>n.extras?.gamebrainStride!==undefined);
  check(steps.length===1);
  const stride=steps[0].extras.gamebrainStride;
  check(Number.isFinite(stride)&&stride>=.04&&stride<=3);
  return stride;
}
function playerClips(stride,durations){
  return Object.fromEntries(controls.map((name,i)=>{
    const seconds=durations[i],frames=Math.round(seconds*24);
    check(frames>=3&&frames<=192&&Math.abs(seconds-frames/24)<.00001);
    return [name,{action:i+1,seconds:frames/24,...name==='walk'&&{stride}}];
  }));
}

export function movementFor(avatar,model){
  const clips=model.controller;
  if(clips)avatar.controls={...clips,walk:{...clips.walk,stride:clips.walk.stride*avatar.height/100}};
}

export async function stageModel(bytes,playable=false){
  try{
    check(bytes.length<=maxStageModel);
    const m=await readGlbDocument(bytes,bytes.length);
    // Keep one optional head marker as an index. Never send user-defined
    // rig names, project notes or clip labels through to the monitor.
    const head=m.nodes?.findIndex(n=>typeof n.name==='string'&&/(?:^|[.:_ -]|mixamorig)head$/iu.test(n.name));
    const stride=playable?playerStride(m):null;
    clean(m);
    check((m.extensionsRequired??[]).every(key=>supported.includes(key)));
    m.extensionsUsed=(m.extensionsUsed??[]).filter(key=>supported.includes(key));
    m.asset={version:'2.0'};
    const start=28+bytes.readUInt32LE(12);
    const bin=bytes.subarray(start,start+m.buffers[0].byteLength);
    const buffers=readBuffers(m,bin);
    const seen=readScene(m,buffers.accessors);
    if(seen.has(head))m.nodes[head].name='AimPoint';
    const durations=readClips(m,buffers,seen);
    return {bytes:encodeGlbDocument(m,bin),count:durations.length,firstSeconds:durations[0]??0,
      ...playable&&{controller:playerClips(stride,durations)}};
  }catch{throw problem();}
}

export async function stageSources(stage,p,libraryFiles,plan){
  const sources=new Map(),models=new Map();
  for(const [slot,model] of sceneModels(plan)){
    if(!sources.has(model.version))sources.set(model.version,await loadStageModel(stage,p,libraryFiles,model.version));
    const item=sources.get(model.version);
    if(model.motion>item.count)throw new StudioError('Choose an action that belongs to this model.',409);
    models.set(slot,item);
  }
  return models;
}

export async function loadStageModel(stage,p,libraryFiles,version){
  if(!libraryFiles)throw new StudioError('Enable the project Library to use 3D models.',409);
  const source=stage.model(p,version),chunks=[];
  for await(const chunk of libraryFiles.archiveChunks(source))chunks.push(chunk);
  const item=await stageModel(Buffer.concat(chunks),stage.hasControls?.(p,version));
  stage.model(p,version);
  return item;
}
