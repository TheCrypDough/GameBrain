import {releaseGame} from '../figure/game-release.mjs';
import {defaultFigure,readFigure} from '../figure/recipe.mjs';
import {standalone} from '../figure/portable.mjs';
import {encounterContent} from './page.mjs';
import {readEncounter} from './rules.mjs';

// The exported game has no route back to Studio. Even its title is
// derived from a known creature, not the private name of the take.
export function encounterHTML(settings,actor){
  const data=readEncounter(settings),player={...readFigure(actor??defaultFigure),name:'Player'};
  data.title=data.creature;
  return standalone('encounter',escape=>encounterContent({view:{data,player},portable:true},escape));
}

export async function exportEncounter(p,id,action,tools){
  const {store}=tools;
  return releaseGame(p,id,action,tools,{
    book:store.encounters,filename:'GameBrain-encounter.html',
    game:saved=>encounterHTML(saved.data,saved.actor?store.actors.open(p,saved.actor).data:null)
  });
}
