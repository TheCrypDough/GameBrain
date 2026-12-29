import {unpack} from './file.mjs';
import {timeline} from './sequence.mjs';
import {board,draw} from './pictures.mjs';

// Runs in the offline film printer. The only raster input is the verified
// picture set of this revision. There is no live editor or overlay here.
export function setup({width,height}){
  const canvas=board(width,height),ctx=canvas.getContext('2d',{alpha:false});
  const pictures=[];
  let time;
  function frame(index){
    ctx.fillStyle='#101110';ctx.fillRect(0,0,width,height);
    draw(ctx,time,time.exposures[index],pictures);
    return canvas;
  }
  frame.loadImage=async url=>{
    const data=await unpack(await (await fetch(url)).blob());
    time=timeline(data.plan,data.pictures.length);
    for(const pic of data.pictures)pictures.push({...pic,canvas:await createImageBitmap(pic.png)});
  };
  return frame;
}
