import {playablePlayer} from './player.mjs';
import {surfaceData} from './surfaces.mjs';
import {portableDirection} from './direction.mjs';
import {standalone} from '../figure/portable.mjs';
import {shotData} from './shots.mjs';
import {StudioError} from '../studio-fields.mjs';
import {tripPanel} from './trip-page.mjs';
import {landKind,readLand,readView} from './plan.mjs';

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
