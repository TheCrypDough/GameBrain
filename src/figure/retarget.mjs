import {Quaternion,Vector3} from 'three';
import {StudioError} from '../studio-fields.mjs';
import {readGlbDocument} from '../glb-model.mjs';

const bad=()=>new StudioError('Choose a pinned actor fitted in Capture a performance.',409);
function must(ok){if(!ok)throw bad();}
const names=['Hips','Spine','Chest','Head','LeftArm','LeftForeArm','LeftHand','RightArm','RightForeArm','RightHand',
  'LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase','RightUpLeg','RightLeg','RightFoot','RightToeBase','Root','LeftClavicle','RightClavicle'];

// Only take regular float channels with the layout of our solver's export.
// No source GLB, names, image coordinates or project references go to play.
function channels(doc,bin){
  const {nodes,animations,bufferViews,accessors}=doc;
  must(nodes.length===22&&names.every((name,i)=>nodes[i].name===name)&&animations.length===1);
  const [{channels,samplers}]=animations;
  must(channels.length===42&&samplers.length===42);
  function floats(id,arity){
    const a=accessors[id],v=bufferViews[a.bufferView];
    const {count}=a,offset=v.byteOffset??0;
    must(Number.isInteger(count)&&count>=25&&count<=241&&a.componentType===5126&&
      a.type===(arity===4?'VEC4':'SCALAR')&&!a.byteOffset&&!a.sparse&&!v.byteStride&&v.buffer===0&&
      v.byteLength===arity*count*4&&Number.isSafeInteger(offset)&&offset>=0&&offset+v.byteLength<=bin.length);
    const data=Array.from({length:count*arity},(_,i)=>bin.readFloatLE(offset+i*4));
    must(data.every(Number.isFinite));
    return data;
  }
  const timeline=samplers[0].input,times=floats(timeline,1);
  const fps=Math.round(1/times[1]);
  must([12,24,30].includes(fps)&&times.every((v,i)=>Math.abs(v-i/fps)<.00001));
  const seconds=(times.length-1)/fps;
  must(seconds>=2&&seconds<=8);
  const tracks=new Map();
  for(const {target,sampler} of channels){
    if(target.path!=='rotation')continue;
    const s=samplers[sampler];
    must(s.input===timeline&&s.interpolation==='LINEAR'&&!tracks.has(target.node));
    const values=floats(s.output,4);
    must(values.length===4*times.length);
    const q=times.map((_,i)=>new Quaternion().fromArray(values,4*i));
    must(q.every(v=>Math.abs(v.lengthSq()-1)<.0001));
    tracks.set(target.node,q);
  }
  must(names.every((_,i)=>tracks.has(i)));
  return {tracks,seconds};
}

// Bloodshot has lateral upper arms at bind (+/- X). Studio's sleeves
// point down (-Y). Change the local axes of the elbow and hand too.
export async function retargetGesture(bytes){
  try{
    must(bytes.length<3*1024*1024);
    const doc=await readGlbDocument(bytes,bytes.length);
    const {tracks,seconds}=channels(doc,bytes.subarray(28+bytes.readUInt32LE(12)));
    const frames=Math.round(seconds*24),rows=[];
    const axis=new Vector3(0,0,1);
    for(let frame=0;frame<=frames;frame++){
      const q=id=>{
        const track=tracks.get(id);
        const progress=frame*(track.length-1)/frames;
        const a=Math.floor(progress),b=Math.ceil(progress);
        return track[a].clone().slerp(track[b],progress-a);
      };
      const row=[];
      const put=value=>row.push(...value.normalize().toArray().map(n=>+n.toFixed(6)));
      put(q(18).multiply(q(0)).multiply(q(1)));
      put(q(2));put(q(3));
      for(const left of [true,false]){
        const arm=left?4:7;
        const basis=new Quaternion().setFromAxisAngle(axis,(left?1:-1)*Math.PI/2);
        put(q(left?19:20).multiply(q(arm)).multiply(basis));
        for(const joint of [arm+1,arm+2])
          put(basis.clone().invert().multiply(q(joint)).multiply(basis));
      }
      rows.push(row);
    }
    return {frames,seconds:frames/24,rows};
  }catch{throw bad();}
}

export async function capturedGesture(store,p,id,libraryFiles,check){
  if(!libraryFiles)throw bad();
  const model=store.library.performanceModel(p,id);
  must(model.size>0&&model.size<3*1024*1024);
  const chunks=[];
  for await(const data of libraryFiles.archiveChunks({...model,id}))chunks.push(data);
  const gesture=await retargetGesture(Buffer.concat(chunks));
  check();
  must(store.library.performanceModel(p,id).sha256===model.sha256);
  return {gesture,model};
}
