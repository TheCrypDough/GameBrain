import {limits} from './sequence.mjs';

const within=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi;

export function checkPace({fps,count,step,hold}){
  if(!within(count,2,limits.count)||!within(step,1,count)||!within(fps,1,60)||!within(hold,1,240))
    throw new Error('Choose a step in this take and hold it for 1 to 240 frames.');
  return {fps,count,step,hold};
}
export function paceLine(target){
  if(!target)return '';
  const {fps,step,hold}=checkPace(target);
  return 'Keep '+fps+' fps and step '+step+' at '+hold+(hold===1?' frame.':' frames.');
}
export function honorsPace({poses,fps},target){
  return !target||fps===target.fps&&poses.length===target.count&&poses[target.step-1]?.hold===target.hold;
}
