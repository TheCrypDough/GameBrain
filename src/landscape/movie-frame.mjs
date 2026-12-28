import {readLand,landSettings} from './landscape/plan.mjs';
import {landscapeScene} from './landscape/scene.mjs';
import {landscapePlants,createGrid} from './landscape/grid.mjs';
import {cameraFrames} from './landscape/shots.mjs';
import {floorAt} from './landscape/traversal.mjs';
import {sampleEnvironment} from './environment/sampler.mjs';

export function setup({recipe,width,height}){
  const canvas=document.createElement('canvas');
  canvas.width=width;
  canvas.height=height;
  const data=readLand(recipe),plan=landSettings(data),grid=createGrid(plan);
  const frames=cameraFrames(recipe,{water:plan.water,ground:(x,y)=>floorAt(grid,x,y)});
  const scene=landscapeScene(canvas);
  scene.setGrid(grid);
  scene.setPlants(landscapePlants(grid,plan),recipe.surface);
  let valid=true;
  canvas.addEventListener('webglcontextlost',()=>{valid=false;});
  return index=>{
    if(!valid)throw new Error('The landscape renderer stopped.');
    const {view,second}=frames[index];
    scene.render({data,plan,grid,style:recipe.style,state:sampleEnvironment(plan.profile,second),view});
    return canvas;
  };
}
