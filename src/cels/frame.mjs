import {formats} from './model.mjs';
import {renderer,surface} from './paint.mjs';

export function setup(clip){
  const draw=renderer(),canvas=surface(...formats[clip.size]);
  return index=>{
    draw(canvas,clip,index,{paper:true});
    return canvas;
  };
}
