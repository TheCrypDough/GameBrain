import {playablePlayer} from './player.mjs';
import {surfaceData} from './surfaces.mjs';
import {portableDirection} from './direction.mjs';
import {standalone} from '../figure/portable.mjs';
import {tripPanel} from './trip-page.mjs';
import {landKind,readLand,readView} from './plan.mjs';

// Only the portable settings enter the HTML. Never pass project or workflow data.
export async function walkHTML(data){
  const {clock,position}=readView(data);
  const recipe={kind:landKind,land:readLand(data),frame:{...position,clock},...surfaceData(data),...portableDirection(data.style),...playablePlayer(data)};
  return standalone('landscape',escape=>tripPanel(escape,recipe),'landscape');
}
