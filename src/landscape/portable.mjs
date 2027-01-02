import {playablePlayer} from './player.mjs';
import {surfaceData} from './surfaces.mjs';
import {portableDirection} from './direction.mjs';
import {standalone} from '../figure/portable.mjs';
import {shotData,readShots,totalFrames,cameraFrames} from './shots.mjs';
import {createGrid} from './grid.mjs';
import {floorAt} from './traversal.mjs';
import {StudioError} from '../studio-fields.mjs';
import {tripPanel} from './trip-page.mjs';
import {landKind,readLand,readView,landSettings} from './plan.mjs';

// Only the portable settings enter the HTML. Never pass project or workflow data.
export async function walkHTML(data,visit=null,opening=false){
  if(opening&&!data.shots?.length)throw new StudioError('Save a version with camera shots to include an opening.',409);
  if((data.visit??null)!==(visit?.id??null))throw new Error('Reopen the saved character visit.');
  const {clock,position}=readView(data);
  const recipe={kind:landKind,land:readLand(data),frame:{...position,clock},...(opening&&shotData(data)),...surfaceData(data),...portableDirection(data.style),...playablePlayer(data),...(visit&&{guest:visit.spec})};
  const events=!visit?'landscape':!visit.spec.graph.nodes.some(row=>row.memory)?'walkvisit':
    visit.spec.task==='none'?'walkpromise':'walkerrand';
  return standalone('landscape',escape=>tripPanel(escape,recipe),events);
}

// A race starts with this tile and optional camera shots. The editor's
// player and every visitor, dialogue, task and team credit stay behind.
export function raceHTML(data,opening=false){
  if(opening&&!data.shots?.length)throw new StudioError('Save a camera sequence before exporting a race opening.',409);
  const {clock,position}=readView(data);
  const recipe={kind:landKind,land:readLand(data),frame:{...position,clock},race:true,
    ...(opening&&shotData(data)),...surfaceData(data),...portableDirection(data.style)};
  return standalone('landscape',escape=>tripPanel(escape,recipe),'rally');
}

// Never truncate or refit a move. Easing, terrain clearance and a lens
// change all depend on the original shot's full length. Ship the samples
// up to the chosen picture, without any later keys, cast or visit.
export async function handoffHTML(data,picture){
  const shots=readShots(data);
  if(!Number.isInteger(picture)||picture<1||picture>totalFrames(shots))
    throw new StudioError('Choose a picture in the saved movie.',404);
  const land=readLand(data),plan=landSettings(land),grid=createGrid(plan);
  const {clock,position}=readView(data);
  const samples=cameraFrames({shots,frame:{clock}},{water:plan.water,ground:(x,y)=>floorAt(grid,x,y)});
  const handoff=samples.slice(0,picture).map(({view,index,second})=>({view,index,second}));
  const recipe={kind:landKind,land,frame:{...position,clock},handoff,...surfaceData(data),...portableDirection(data.style)};
  return standalone('landscape',escape=>tripPanel(escape,recipe),'landscape');
}
