import {createHash} from 'node:crypto';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {encodeGlbDocument,readGlbDocument} from '../glb-model.mjs';
import {writeGlb} from '../cast/write-glb.mjs';
import {buildActor} from './mesh.mjs';
import {action} from './action.mjs';
import {cleanWave} from '../cast/render.mjs';
import {sampleRate} from './stage-voice.mjs';
import {lighting,moves,timing} from './recipe.mjs';
import {nightSet,stageLight} from './stage-set.mjs';
import {stageTime,fps} from './stage.mjs';
import {filmedAction} from './film-performance.mjs';
import {stageCamera,frameCamera,mark,modelPlacement,performer} from './stage-blocking.mjs';
import {walkMap} from './stage-floor.mjs';
import {responses,motionName,handoffSeconds,responseEvent,responseCamera} from './stage-dressing.mjs';
import {spots,radius} from './inside-rules.mjs';
import {unpackFilm} from './film-media.mjs';
import {worldGlb,outdoor} from './film-world.mjs';

const round=n=>Math.round(n*1000000)/1000000;
const color=n=>'#'+n.toString(16).padStart(6,'0');

// A model has already been validated and scrubbed in Studio. Name its
// clips by index to avoid importer-specific names. Measure the same rest
// pose as the film, without opening any image, URL or filesystem path.
async function imported(bytes,save,rest){
  const m=await readGlbDocument(bytes,bytes.length);
  const binary=bytes.subarray(28+bytes.readUInt32LE(12));
  if(m.buffers.length!==1||m.buffers[0].uri!==undefined||m.images?.some(i=>i.uri!==undefined))
    throw Error('The film needs a local model.');
  // Blender applies the first action on import. A still prop or avatar
  // must retain the authored bind pose, even if its file contains clips.
  if(rest)delete m.animations;
  m.animations?.forEach((clip,index)=>{clip.name='Take'+(index+1);});
  const path=save(encodeGlbDocument(m,binary),'glb');
  for(const key of ['images','textures','samplers','materials'])delete m[key];
  for(const mesh of m.meshes)for(const primitive of mesh.primitives)delete primitive.material;
  const manager=new T.LoadingManager();
  manager.setURLModifier(()=>{throw Error('The model must be self-contained.');});
  const input=encodeGlbDocument(m,binary);
  const {scene,animations}=await new GLTFLoader(manager).parseAsync(
    input.buffer.slice(input.byteOffset,input.byteOffset+input.byteLength),'');
  const placement=modelPlacement(T,scene,animations,()=>{});
  return {path,placement,animations};
}

async function nativeActor(figure,performance){
  const rig=buildActor(T,figure);
  if(performance?.tracks.some(track=>track.name.endsWith('.morphTargetInfluences')))
    rig.expression=rig.expressionKeys();
  const clips=Object.keys(moves).map(motion=>action(T,rig,{...figure,motion,travel:false,
    ...(performance&&{poses:figure.poses??{}})}));
  if(performance)clips.push(performance);
  return writeGlb(rig.base,clips);
}

async function blocking({scene,assets},save,model){
  const {figures,plan,mouths,speaking,settings}=scene;
  const {frames,width,height,shots}=stageTime(plan);
  const world=new T.Scene(),camera=stageCamera(T);
  const pair=figures.length===2,cast=[],players=[],files={};
  const step=plan.style?.step??1;
  for(const [slot,bytes] of assets){
    if(['a','b','piece'].includes(slot))continue;
    files[slot]=save(bytes,slot==='plate'?'png':'wav');
  }
  const exterior=plan.site?outdoor(plan.site):null;
  if(plan.dressing||!['photo','key'].includes(plan.set)){
    files.set=await model({set:plan.set,site:plan.site,dressing:plan.dressing},()=>worldGlb(plan,exterior?.location));
  }

  async function prop(slot,spec){
    const {path,placement,animations}=await imported(assets.get(slot),save,!settings&&!spec.motion);
    const {motion,height,x,y,z,yaw,speed,shadow}=spec;
    const info={file:path,external:true,x:x/100,y:y/100,z:z/100,yaw,shadow,
      offset:placement.origin.position.toArray(),scale:height/(placement.height*100),
      motion:motion?'Take'+motion:'',duration:animations[motion-1]?.duration??0,speed:speed/100,samples:[]};
    return {info,place(n){
      info.samples.push([placement.place(n,spec,step),0]);
      return placement.subject(spec);
    },dispose:placement.close};
  }
  for(const [index,figure] of figures.entries()){
    const slot=index?'b':'a',side=index?-1:1;
    const {x,yaw}=mark(plan,pair,side);
    const {avatar,delay,finish}=plan[slot];
    const clips=Object.fromEntries(Object.keys(moves).map(motion=>[motion,timing({...figure,motion})]));
    if(avatar){
      const obj=await prop(slot,{...avatar,x,y:0,z:0,yaw:avatar.yaw+yaw,shadow:true,delay,repeat:finish==='loop'});
      cast.push({...obj.info,slot,clips:avatar.controls??clips,mark:yaw,top:avatar.height/100});
      players.push(obj);
    }else{
      const directed=plan.acting?.[slot]?.length||!!plan[slot].glance;
      const rig=performer(T,world,figure),samples=[];
      const file=directed?await model({figure,plan,slot,pair},()=>{
        const performance=filmedAction(T,rig.animation,n=>rig.place(plan,n,pair,side),frames,fps);
        return nativeActor(figure,performance);
      }):await model(figure,()=>nativeActor(figure));
      cast.push({slot,file,external:false,x:x/100,y:0,z:0,yaw,mark:yaw,shadow:true,top:rig.top,
        offset:[0,0,0],scale:1,motion:directed?'Dialogue':figure.motion,samples,clips});
      players.push({place(n){
        const [at,z]=rig.place(plan,n,pair,side,mouths?.[slot]?.[n]);
        samples.push([directed?n/fps:at,z]);
        return rig;
      },dispose:rig.dispose});
    }
  }
  const propSet=plan.piece?await prop('piece',plan.piece):null;
  const cameraFrames=[];
  for(let n=0;n<frames;n++){
    propSet?.place(n);
    const subjects=players.map(player=>player.place(n));
    const {distance,strength}=frameCamera(T,camera,subjects,plan,n,width,height);
    if(plan.site&&camera.position.y<.12){
      const centre=camera.getWorldDirection(new T.Vector3()).multiplyScalar(camera.position.length()).add(camera.position);
      camera.position.y=.12;camera.lookAt(centre);
    }
    cameraFrames.push([...camera.position.toArray(),...camera.quaternion.toArray(),camera.fov,distance,strength]);
  }
  for(const player of players)player.dispose();
  propSet?.dispose();
  const [sky,ground,ambient,key,power,rim,edge]=stageLight(plan,lighting);
  const night=nightSet(plan.set);
  const light={sky:color(sky),ground:color(ground),ambient,key:color(key),power,rim:color(rim),edge};
  const floor=settings&&walkMap(plan.dressing,pair,plan.gap,settings.slot);
  const details=plan.dressing?.flatMap((item,i)=>{
    const {response,kind}=item;
    if(!response||!settings&&response!=='film')return [];
    const {channel,axis,samples}=responses[kind];
    return [{name:motionName(i),event:responseEvent(item),channel,axis,samples,
      ...(item.cue?{cue:item.cue}:{seconds:handoffSeconds}),
      ...(response==='detail'?{insert:responseCamera(item,width/height)}:{})}];
  });
  return {settings,...(floor&&{floor}),...(details?.length&&{details}),...(scene.cues&&{cues:scene.cues}),files,width,height,frames,shots,plan,light,...(night&&{night}),step,camera:cameraFrames,cast,
    ...(propSet&&{prop:propSet.info}),...(exterior&&{weather:exterior.weather}),mouths:mouths??{},speaking:speaking??{}};
}

// No private record, account, credential, path or request reaches this
// conversion. File names come only from a sequence number and allowlist.
export function filmExchange(bytes,branch){
  return exchange(unpackFilm(bytes,branch));
}

export function performanceExchange({scene,assets}){
  const media=new Map();
  for(const [slot,data] of assets){
    const bytes=Buffer.from(data.buffer,data.byteOffset,data.byteLength);
    media.set(slot,slot==='audio'?cleanWave(bytes,sampleRate):bytes);
  }
  return exchange({packets:[{scene,assets:media}]});
}

async function exchange({packets,targets,compiled}){
  const scenes=[],objects=new Map(),resources=new Map(),files={};
  let size=0;
  function save(input,ext){
    const data=Buffer.isBuffer(input)?input:Buffer.from(input);
    const key=createHash('sha256').update(data).digest('hex')+ext;
    if(objects.has(key))return objects.get(key);
    size+=data.length;
    if(size>224*1024*1024)throw Error('This film needs smaller models or fewer locations.');
    const name='media/item'+String(objects.size+1).padStart(3,'0')+'.'+ext;
    objects.set(key,name);files[name]=data;
    return name;
  }
  async function model(data,render){
    const key=JSON.stringify(data);
    if(!resources.has(key))resources.set(key,save(await render(),'glb'));
    return resources.get(key);
  }
  for(const packet of packets)scenes.push(await blocking(packet,save,model));
  const film=targets?{format:'gamebrain.playable-film.v1',fps,spots,radius,targets,compiled,scenes}:
    {format:'gamebrain.performance.v1',fps,scenes};
  const json=JSON.stringify(film,(_,v)=>typeof v==='number'?round(v):v);
  return {files,film:JSON.parse(json)};
}
