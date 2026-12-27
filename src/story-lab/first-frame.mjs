import {projector} from './first-picture.mjs';
import {atFrame} from './first-look.mjs';

export function setup({clip}){
  const canvas=document.createElement('canvas');
  canvas.width=1280;
  canvas.height=720;
  const draw=projector(canvas);
  return frame=>{
    draw(clip,atFrame(clip,frame));
    return canvas;
  };
}
