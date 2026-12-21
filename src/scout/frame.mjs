import { preview } from './view.mjs';
import { groundField } from './field.mjs';
import { poseAt } from './plan.mjs';
import { decodeScene } from './unpack.mjs';

export function setup(plan) {
  const scene=decodeScene(plan.geometry);
  const field=groundField(scene);
  const canvas=document.createElement('canvas');
  canvas.width=1280;
  canvas.height=720;
  const stage=preview(canvas,scene,field,{capture:true});
  return frame=>{
    stage.draw(poseAt(plan,field,frame));
    if(canvas.getContext('webgl2').isContextLost())throw new Error('Check the 3D renderer');
    return canvas;
  };
}
