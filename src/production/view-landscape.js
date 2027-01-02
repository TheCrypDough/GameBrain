import {landscapeScene} from '../landscape/scene.mjs';
import {starterLand} from '../landscape/move-design.mjs';
import {readLand,readView,landSettings} from '../landscape/plan.mjs';
import {createGrid,landscapePlants} from '../landscape/grid.mjs';
import {survey} from '../landscape/traversal.mjs';
import {cameraFrames,fps} from '../landscape/shots.mjs';
import {sampleEnvironment} from '../environment/sampler.mjs';

export function landscapeView(file,canvas,signal,opening=null,width=800){
  signal.throwIfAborted();
  const starter=opening&&starterLand(opening);
  if(starter)file=starter.file;
  const data=starter?.data??readLand(file),plan=starter?.plan??landSettings(data),{position,clock}=readView(file);
  const grid=starter?.grid??createGrid(plan),plants=starter?.plants??landscapePlants(grid,plan);
  const film=cameraFrames(file,survey(grid,plan,plants));
  canvas.width=width;
  canvas.height=width*9/16;
  const scene=landscapeScene(canvas);
  signal.addEventListener('abort',()=>scene.dispose(),{once:true});
  scene.setGrid(grid);
  scene.setPlants(plants,file.surface);
  return {frames:film.length,fps,opening:opening?file:null,draw(n){
    const frame=film[n];
    const state=sampleEnvironment(plan.profile,frame?.second??clock);
    scene.render({data,plan,grid,state,style:file.style,view:frame?.view??position});
    return frame?'Shot '+(frame.index+1)+' of '+file.shots.length:'Saved view';
  }};
}
