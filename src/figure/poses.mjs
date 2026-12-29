// Angles are relative to the performed motion. The actor faces +Z,
// their anatomical left is +X. A key uses the same 24 fps frame as the
// review controls. No author text or URLs travel in this data.
export const channels=[
  ['gaze','Eyes left',-100,100,'%'],['turn','Head left',-50,50,'°'],
  ['chin','Chin up',-24,24,'°'],['tilt','Tilt right',-24,24,'°'],
  ['blink','Close eyes',0,100,'%'],
  ['twist','Chest left',-35,35,'°'],['lean','Lean forward',-12,16,'°'],
  ['left','Left reach',-25,85,'°'],['right','Right reach',-25,85,'°'],
  ['curlLeft','Left elbow',-35,100,'°'],['curlRight','Right elbow',-35,100,'°']
];
export const curves={smooth:'Ease in and out',linear:'Even speed',hold:'Hold until next key'};
export const capacity=12;
const check=ok=>{if(!ok)throw new Error('Check the motion, frame order and values in the pose track.');};
const object=o=>o&&typeof o==='object'&&!Array.isArray(o);
export const neutral=()=>channels.map(()=>0);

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
      check(Array.isArray(row)&&row.length===channels.length+2);
      const [frame,curve,...values]=row;
      check(Number.isInteger(frame)&&frame>last&&frame<frames);
      check(typeof curve==='string'&&Object.hasOwn(curves,curve));
      check(channels.every(([, ,lo,hi],i)=>Number.isInteger(values[i])&&values[i]>=lo&&values[i]<=hi));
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
    return [last,...tail];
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
  return channels.map((_,i)=>left[i+2]+(right[i+2]-left[i+2])*weight);
}
