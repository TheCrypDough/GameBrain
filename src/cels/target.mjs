// Preserve the relative rhythm given by the animator while fitting the
// requested span. A fixed ending does not compete for any of these frames.
// Allocate whole frames to the largest remaining deficit, with ties in order.
export function fitHolds(t,holds){
  if(!t.frames||t.frames===holds.reduce((n,x)=>n+x,0))return holds;
  const span=t.frames-(t.last??0);
  const weights=t.last?holds.slice(0,-1):holds;
  const total=weights.reduce((n,x)=>n+x,0);
  const lengths=weights.map(()=>1);
  for(let assigned=lengths.length;assigned<span;assigned++){
    let best=-Infinity,pick=-1;
    for(let i=0;i<weights.length;i++){
      const deficit=weights[i]*span-lengths[i]*total;
      if(lengths[i]<240&&deficit>best){best=deficit;pick=i;}
    }
    lengths[pick]++;
  }
  if(t.last)lengths.push(t.last);
  return lengths;
}

// The same visible parameters go to the creator, every crew member and
// the local adapter. No numbers are inferred from free-form prose.
export const earlierCelJob='Number key drawings, breakdowns and holds. Specify the total frames and contact drawing.';
export function validTarget(t){
  const fit=(n,max)=>Number.isSafeInteger(n)&&n>=1&&n<=max;
  if(!t||typeof t!=='object'||!fit(t.fps,60)||!fit(t.count,12)||t.count<2||!(t.last===null||fit(t.last,240)))return false;
  if(!Object.hasOwn(t,'frames'))return Object.keys(t).length===3;
  if(!fit(t.frames,1440))return false;
  const free=t.count-(t.last?1:0),available=t.frames-(t.last??0);
  return Object.keys(t).length===4&&available>=free&&available<=240*free;
}
export function targetLine(t){
  if(!t)return '';
  const total=t.frames?' · '+t.frames+' frames total':'';
  const ending=t.last===null?'':' · hold the last for '+t.last+(t.last===1?' frame':' frames');
  return `Drawing plan · ${t.count} poses at ${t.fps} fps${total}${ending}.`;
}
export function matched(t,plan){
  if(t.frames&&t.frames!==plan.poses.reduce((n,x)=>n+x.hold,0))return false;
  return t.count===plan.poses.length&&t.fps===plan.fps&&(t.last===null||t.last===plan.poses.at(-1).hold);
}
