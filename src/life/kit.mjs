import {renderGlb} from '../cast/glb-worker.mjs';
import {scenery} from '../levels/scenery.mjs';
import {residentFigure} from './residents.mjs';
import {choices,rooms} from './rules.mjs';
import {mark} from './home.mjs';
import {pack} from './track.mjs';

// Only the two fixed, nameless character designs are shared across
// exports. Serialize the first pair and release the cache after a failure.
let cast;
async function residents(){
  const files={};
  for(const [i,key] of ['A','B'].entries())
    files['godot/'+key+'.glb']=await renderGlb({figure:residentFigure(i),game:true});
  return files;
}

export async function householdFiles(take){
  cast??=residents().catch(error=>{cast=null;throw error;});
  const models=await cast;
  const marks=Object.fromEntries(Object.keys(rooms).map(id=>[id,[mark(id,0),mark(id,1)]]));
  return {
    path:new URL('./kit/',import.meta.url),
    profile:{household:pack(take.data),marks,choices,rooms},
    files:['README.md','project.godot','Home.tscn','Home.gd','Rules.gd','Hud.gd'],
    assets:{...models,'godot/Scenery.glb':scenery(take).bytes}
  };
}
