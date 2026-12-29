import {maxPoses,maxHold} from './model.mjs';

export const styles={hold:'Keep key poses',twos:'Animate on twos',ones:'Every frame',snap:'Hold, then move'};
export const endings={still:'Hold the last pose',continue:'Keep the gesture moving',loop:'Move back to the start'};
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);

// Split the original holds. The leading edge of each key stays exactly on
// its exposure, including the first drawing after a cut. Reserve every key
// before distributing the remaining drawing slots across the longest gaps.
export function exposureSteps(poses,style,prior,ending='still',fps=24){
  if(!Object.hasOwn(styles,style)||!Object.hasOwn(endings,ending)||poses.some(p=>!Number.isInteger(p.hold)||p.hold<1||p.hold>maxHold))
    throw new Error('Choose a motion style and hold each pose for 1–240 frames.');
  const limit=maxPoses-prior;
  if(limit<poses.length)throw new Error('Keep 48 drawings per action. Start a new action to add these poses.');
  const groups=poses.map(({hold,still},i)=>{
    const moving=(i+1<poses.length?!still:ending!=='still')&&style!=='hold';
    const extra=moving?Math.min(hold-1,style==='twos'?Math.floor((hold-1)/2):
      style==='snap'?Math.floor(hold*.4):hold-1):0;
    return {hold,want:extra+1,count:1};
  });
  const desired=groups.reduce((n,g)=>n+g.want,0);
  for(let n=poses.length;n<Math.min(desired,limit);n++){
    let pick=null;
    for(const g of groups)
      if(g.count<g.want&&(!pick||g.hold/g.count>pick.hold/pick.count))pick=g;
    pick.count++;
  }
  const rows=[],indices=[];
  groups.forEach(({count,hold,want},key)=>{
    indices.push(rows.length);
    const delay=style==='snap'?hold-want:0;
    const boundary=n=>n===count?hold:n?delay+(count===want&&style==='twos'?Math.min(hold,n*2):Math.round(n*(hold-delay)/count)):0;
    for(let k=0;k<count;k++){
      const start=boundary(k);
      const u=k?(start-delay)/(hold-delay):0;
      const cycle=key===poses.length-1&&ending==='continue'?Math.max(1,Math.min(4,Math.round(hold*1.8/fps))):0;
      rows.push({key,hold:boundary(k+1)-start,u,t:smooth(u),cycle});
    }
  });
  return {rows,indices,limited:rows.length<desired};
}

// Move the skeleton before constructing its brush strokes. Legs are solved
// again at the interpolated hip. Use a ballistic rise and drop for jumps.
// Face changes, turns and shot boundaries remain on the director's keys.
export function joints(keys,row){
  const from=keys[row.action],m=row.motion;
  if(!m)return from;
  if(m.cycle){
    // The feet and gaze stay planted. A held wave continues through
    // elbow rotation, with a smaller follow-through in the upper arm.
    const pose=[...from],breath=Math.sin(Math.PI*m.u)**2;
    const reach=Math.sin(2*Math.PI*m.u*m.cycle);
    pose[1]+=3.5*breath;
    pose[2]+=2.5*breath;
    if(row.action==='wave'||row.action==='cheer'){
      pose[7]+=5*reach;
      pose[8]+=24*reach;
      if(row.action==='cheer')pose[6]-=21*reach;
    }
    return pose;
  }
  const dest=keys[m.to],{t,u}=m;
  return from.map((v,i)=>{
    if(typeof v!=='number')return v;
    if(i===0)return mix(v,dest[i],dest[i]>v?1-(1-u)**2:u*u);
    if(i>=5)return v+((dest[i]-v+540)%360-180)*t;
    return mix(v,dest[i],t);
  });
}

export function drawingAt(poses,{hold,key,t,u,cycle},paired){
  const old=poses[key],row={...old,hold,motion:null};
  if(!u)return row;
  const next=cycle?old:poses[(key+1)%poses.length];
  row.note='';
  row.motion={to:next.action,u,t,cycle};
  for(const field of ['x','lift'])row[field]=Math.round(mix(old[field],next[field],t));
  if(paired){
    row.motion.toPartner=next.reaction;
    row.motion.toHolder=next.holder;
    for(const field of ['across','elevation'])row[field]=Math.round(mix(old[field],next[field],t));
  }
  return row;
}
