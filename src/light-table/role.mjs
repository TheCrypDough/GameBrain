import {timingPlan} from '../cels/model.mjs';
import {limits} from './sequence.mjs';

export const priorMiniature={animator:'Give an exposure sheet for one move on held frames with stable contact.'};
export const miniatureMotion=[
  ['poses','Acting keys',214,'Describe the physical action in order. Pick a contact point that must stay fixed between pictures.'],
  ['timing','Exposure sheet',240,'One named movement and a positive hold in frames per picture. Use short, visible actions.'],
  ['spacing','Registration check',206,'Name the set edge to align, the moving part to follow and the fastest change between pictures.']
];
export function readMiniature(text){
  const {fps,poses}=timingPlan(text);
  const frames=poses.reduce((sum,p)=>sum+p.hold,0);
  if(poses.length<2||poses.length>limits.count||frames>limits.frames)
    throw new Error('Plan 2–48 pictures and no more than 1,200 frames for this take.');
  return {fps,frames,poses:poses.map(({note,hold})=>({note,hold}))};
}
