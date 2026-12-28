import {clamp,bearing,radians,distance} from './traversal.mjs';

export const fps=24;
export const maxShots=4;
export const totalFrames=shots=>shots.reduce((sum,shot)=>sum+shot.frames,0);
export const maxFrames=fps*12;
export const lenses=[24,35,50,85];
const range={east:[-254,254],north:[-254,254],up:[-320,400],pitch:[-77,77],heading:[0,360]};
function check(value){
  if(!value)throw new Error('Use up to four camera shots and 12 seconds. Check both camera marks.');
}

export function mark(view){
  const result={};
  for(const [key,[low,high]] of Object.entries(range)){
    const value=view?.[key];
    check(Number.isFinite(value)&&value>=low&&value<=high);
    result[key]=value;
  }
  check(lenses.includes(view.lens));
  return {...result,lens:view.lens};
}

function readAim(point){
  const aim={};
  for(const axis of ['east','north','up']){
    const value=point?.[axis],[low,high]=range[axis];
    check(Number.isFinite(value)&&value>=low&&value<=high);
    aim[axis]=value;
  }
  return aim;
}

export function readShots({shots=[]}){
  check(Array.isArray(shots)&&shots.length<=maxShots);
  const list=shots.map(shot=>{
    check(Number.isInteger(shot?.frames)&&shot.frames>=fps/2&&shot.frames<=fps*6);
    check(['ease','linear'].includes(shot.motion));
    return {start:mark(shot.start),...(shot.end!==undefined&&{end:mark(shot.end)}),
      ...(shot.aim!==undefined&&{aim:readAim(shot.aim)}),frames:shot.frames,motion:shot.motion};
  });
  check(totalFrames(list)<=maxFrames);
  return list;
}

export function shotData(file){
  const shots=readShots(file);
  return shots.length?{shots}:{};
}

function camera({start:a,end:b=a,motion},t){
  const f=motion==='ease'?t*t*(3-2*t):t;
  const heading=(a.heading+f*((b.heading-a.heading+540)%360-180)+360)%360;
  const mix=key=>a[key]+(b[key]-a[key])*f;
  return {east:mix('east'),north:mix('north'),up:mix('up'),heading,pitch:mix('pitch'),lens:mix('lens')};
}

// Preview and print use the same finite frame list. Each cut starts on its
// first mark and reaches the end on its last frame. Weather runs across cuts.
export function cameraFrames(file,site){
  const result=[];
  for(const [index,shot] of readShots(file).entries()){
    const views=Array.from({length:shot.frames},(_,i)=>camera(shot,i/(shot.frames-1)));
    const gap=views.map(v=>Math.max(0,site.ground(v.east,v.north)+.65-v.up,site.water+.65-v.up));
    // Anticipate a ridge by up to half a second. Keep the two marks exact
    // unless terrain edited after recording would bury the lens.
    for(const [i,v] of views.entries()){
      let lift=gap[i];
      const last=views.length-1;
      for(let j=Math.max(0,i-12);j<=Math.min(last,i+12);j++){
        const reach=Math.min(12,j<i?last-j:j);
        if(!reach)continue;
        const t=clamp(Math.abs(i-j)/reach,0,1);
        lift=Math.max(lift,gap[j]*(1-t*t*(3-2*t)));
      }
      v.up+=lift;
      if(shot.aim){
        const d=distance(v,shot.aim);
        if(d>.001)v.heading=(bearing(v,shot.aim)+360)%360;
        v.pitch=clamp(Math.atan2(shot.aim.up-v.up,d)/radians,-77,77);
      }
      result.push({view:v,index,lift,second:file.frame.clock+result.length/fps});
    }
  }
  return result;
}
