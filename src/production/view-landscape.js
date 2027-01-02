import {landscapeScene,angle} from '../landscape/scene.mjs';
import {worldOpening} from '../landscape/move-design.mjs';
import {landKind,openingClock,readLand,readView,landSettings} from '../landscape/plan.mjs';
import {createGrid,landscapePlants} from '../landscape/grid.mjs';
import {survey} from '../landscape/traversal.mjs';
import {cameraFrames,fps} from '../landscape/shots.mjs';
import {sampleEnvironment} from '../environment/sampler.mjs';

export function landscapeView(file,canvas,signal,opening=null){
  if(opening)file={kind:landKind,land:opening.land,surface:opening.surface,
    frame:{...angle('vista'),clock:openingClock(opening.land)}};
  signal.throwIfAborted();
  const data=readLand(file),plan=landSettings(data),{position,clock}=readView(file);
  const grid=createGrid(plan),plants=landscapePlants(grid,plan);
  if(opening)file.shots=worldOpening(grid,plan,plants,opening.travel);
  const film=cameraFrames(file,survey(grid,plan,plants));
  canvas.width=800;
  canvas.height=450;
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
