import {loadPlate} from './image.mjs';
import {formats} from '../cels/model.mjs';
import {surface,renderer} from '../cels/paint.mjs';

// The export browser sees marks only. Draw a single approved channel onto
// transparency and leave editing records, erasures and other channels behind.
export function setup({sheets,frames}){
  const draw=renderer();
  let canvas;
  const render=i=>{
    const {slot,pose}=frames[i],{clip,channel}=sheets[slot];
    if(sheets[slot].picture)return sheets[slot].image;
    const [w,h]=formats[clip.size];
    if(!canvas||canvas.width!==w||canvas.height!==h)canvas=surface(w,h);
    const hidden=new Set(channel==='figure'?['back']:channel==='back'?['ink','paint']:[]);
    draw(canvas,{...clip,transparent:true},pose,{hidden});
    return canvas;
  };
  render.loadImage=async(url,slot)=>{sheets[slot].image=await loadPlate(url);};
  return render;
}
