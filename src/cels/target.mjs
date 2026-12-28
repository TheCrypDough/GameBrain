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
