// Angles are relative to the performed motion. The actor faces +Z,
// their anatomical left is +X. A key uses the same 24 fps frame as the
// review controls. No author text or URLs travel in this data.
export const channels=[
  ['gaze','Eyes left',-100,100,'%'],['turn','Head left',-50,50,'°'],
  ['chin','Chin up',-24,24,'°'],['tilt','Tilt right',-24,24,'°'],
  ['blink','Close eyes',0,100,'%'],
  ['twist','Chest left',-35,35,'°'],['lean','Lean forward',-12,16,'°'],
  ['left','Left reach',-25,85,'°'],['right','Right reach',-25,85,'°'],
  ['curlLeft','Left elbow',-35,100,'°'],['curlRight','Right elbow',-35,100,'°'],
  ['eyesUp','Eyes up',-100,100,'%'],['corners','Mouth corners',-100,100,'%'],
  ['brow','Brow angle',-100,100,'%'],['lift','Brow height',-100,100,'%']
];
export const curves={smooth:'Ease in and out',linear:'Even speed',hold:'Hold until next key'};
export const capacity=12;
const check=ok=>{if(!ok)throw new Error('Check the motion, frame order and values in the pose track.');};
const object=o=>o&&typeof o==='object'&&!Array.isArray(o);
export const neutral=()=>channels.map(()=>0);
const firstFace=11;
export function animatesFace(poses){
  return Object.values(poses??{}).some(track=>track.keys.some(row=>row.slice(2+firstFace+1).some(Boolean)));
}

// Rebuild in stable gesture order. The length at the last edit is saved
// with each track so experimenting with speed never accumulates rounding.
export function readPoses(input,moves){
  check(object(input)&&Object.keys(input).length&&Object.keys(input).every(m=>Object.hasOwn(moves,m)));
  const poses={};
  for(const [m,[,duration]] of Object.entries(moves)){
    if(!Object.hasOwn(input,m))continue;
    const track=input[m];
    check(object(track)&&Object.keys(track).length===2&&Object.hasOwn(track,'frames')&&Object.hasOwn(track,'keys'));
    const {frames,keys}=track;
    check(Number.isInteger(frames)&&frames>=Math.round(duration*2/3)&&frames<=duration*2);
    check(Array.isArray(keys)&&keys.length>0&&keys.length<=capacity);
    let last=-1;
    const clean=[];
    for(const row of keys){
      // Preserve the exact eleven-channel representation of earlier takes.
      // Only an actual pose edit expands a track to include facial controls.
      check(Array.isArray(row)&&(row.length===firstFace+2||row.length===channels.length+2));
      const [frame,curve,...values]=row;
      check(Number.isInteger(frame)&&frame>last&&frame<frames);
      check(typeof curve==='string'&&Object.hasOwn(curves,curve));
      check(values.every((v,i)=>Number.isInteger(v)&&v>=channels[i][2]&&v<=channels[i][3]));
      clean.push([frame,curve,...values]);
      last=frame;
    }
    poses[m]={frames,keys:clean};
  }
  return poses;
}

export function keysAt(track,frames){
  if(!track)return [];
  // Reserve one frame per remaining key even at maximum speed.
  let last=-1;
  return track.keys.map(([frame,...tail],i)=>{
    const near=Math.round(frame*frames/track.frames);
    last=Math.max(last+1,Math.min(near,frames-track.keys.length+i));
    return [last,...tail,...Array(channels.length+1-tail.length).fill(0)];
  });
}

export function poseAt(keys,frames,time){
  const bounded=Math.max(0,Math.min(frames,time));
  const x=Math.abs(bounded-Math.round(bounded))<1e-8?Math.round(bounded):bounded;
  let left=[0,'smooth',...neutral()];
  let right=[frames,'smooth',...(keys[0]?.[0]===0?keys[0].slice(2):neutral())];
  for(const key of keys){
    if(key[0]<=x){left=key;continue;}
    right=key;break;
  }
  const f=(x-left[0])/(right[0]-left[0]);
  const weight=left[1]==='hold'&&f<1?0:left[1]==='smooth'?f*f*(3-2*f):f;
  return channels.map((_,i)=>{
    const a=left[i+2]??0,b=right[i+2]??0;
    return a+(b-a)*weight;
  });
}
