import {restore} from './volume.mjs';
import {createStage,orbit} from './stage.mjs';

export function setup(plan){
  const canvas=document.createElement('canvas');
  canvas.width=1280;canvas.height=720;
  document.body.append(canvas);
  const engine=createStage(canvas,restore(plan.blocks));
  engine.light(plan.light);
  const from={...engine.initial(),...plan.camera};
  return i=>{
    if(engine.lost())throw new Error('Graphics interrupted.');
    engine.draw(orbit(from,i/plan.frames),i/plan.fps);
    return canvas;
  };
}
