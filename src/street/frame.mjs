import {stage} from './world.mjs';
import {layout,startWalk} from './plan.mjs';

export function setup(plan) {
  const canvas=document.createElement('canvas');
  const render=stage(canvas,{capture:true});
  const set=layout({...plan.config,name:'Street'});
  const view={mode:'film',walk:startWalk(),block:false,small:false};
  return frame=>{
    view.frame=frame;
    const stats=render.draw(set,view,frame/24,1280,720);
    if(!stats.triangles||canvas.getContext('webgl2').isContextLost())throw Error('Check the 3D renderer');
    return canvas;
  };
}
