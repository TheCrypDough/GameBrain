import {defaultFigure,timing,bodies} from '../figure/recipe.mjs';
import {viewer} from '../figure/viewer.mjs';
import {paper} from './paper.mjs';
import {size} from './subjects.mjs';

// Sample one actor and one camera scale. No edits to the performance.
export async function projections(data,{source,pose,angles,move,marks}){
  const basic=Object.hasOwn(bodies,source);
  const actor=basic?{...defaultFigure,body:source,motion:'greet'}:{...data};
  if(angles==='turn'&&pose==='rest')Object.assign(actor,{motion:'still',face:'steady',travel:false});
  if(angles==='pose'&&move!=='take')actor.motion=move;
  const {frames}=timing(actor),mid=Math.floor(frames/2);
  const frame=({start:0,middle:mid,end:frames-1})[pose]??0;
  const renderer=paper(),options={pitch:0,zoom:1,ink:false,guides:false,sprite:{pivotY:88}};
  let scene;
  try{
    scene=viewer(renderer);
    scene.build(actor);
    const samples=marks.map(v=>Math.round((frames-1)*v/100));
    if(angles==='pose'&&new Set(samples).size<3)throw new RangeError('Choose three moments farther apart for this motion.');
    const frameset=[0,1,2].map(i=>{
      const time=(angles==='turn'?frame:samples[i])/24;
      const yaw=angles==='turn'?90*i:24;
      scene.draw(actor,{...options,time,yaw},{w:size,h:size},true);
      const canvas=paper(),ctx=canvas.getContext('2d');
      ctx.drawImage(renderer,0,0);
      return canvas;
    });
    return align(frameset);
  }catch(error){
    if(error instanceof RangeError)throw error;
    throw new Error('Could not render the 3D actor. Check WebGL or add pictures instead.');
  }finally{
    scene?.close();
    renderer.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

// The same scale and ground contact across all three views. Preserve space
// for hats, raised arms and a jump instead of fitting each frame separately.
function align(frames){
  const base=.88*size;
  let scale=1.5;
  for(const image of frames){
    const px=image.getContext('2d').getImageData(0,0,size,size).data;
    let top=size,bottom=0,left=size,right=0;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      if(px[4*(y*size+x)+3]<8)continue;
      top=Math.min(top,y);bottom=Math.max(bottom,y+1);
      left=Math.min(left,x);right=Math.max(right,x+1);
    }
    if(top===size)throw new Error('Missing actor');
    scale=Math.min(scale,.70*size/Math.max(1,base-top),.08*size/Math.max(1,bottom-base),
      .46*size/Math.max(1,size/2-left,right-size/2));
  }
  return frames.map(frame=>{
    const canvas=paper(),g=canvas.getContext('2d');
    g.imageSmoothingQuality='high';
    g.drawImage(frame,size*(1-scale)/2,base*(1-scale),size*scale,size*scale);
    return canvas;
  });
}
