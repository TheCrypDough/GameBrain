import {cameraFor} from './pass.mjs';

export function setup(plan){
  const canvas=document.createElement('canvas');
  canvas.width=1280;canvas.height=720;
  const camera=cameraFor(canvas,plan);
  return i=>{
    camera.draw(plan.images[i]);
    return canvas;
  };
}
