import {StudioError} from '../studio-fields.mjs';
import {renderGlb} from '../cast/glb-worker.mjs';
import {roles,outfit} from './costume.mjs';
import {pack} from './track.mjs';
import {scenery} from '../levels/scenery.mjs';

// Each private export has at most three characters. Build them one at a
// time without caching project-specific models between requests.
let exporting=false;
async function models(art,assets){
  if(exporting)throw new StudioError('Another quest cast is exporting. Try again shortly.',409);
  exporting=true;
  try{
    const names=roles.filter(role=>art[role]);
    const made=new Map();
    for(const role of names){
      const figure=outfit(art[role]),key=JSON.stringify(figure);
      if(!made.has(key))made.set(key,await renderGlb({figure,game:true}));
      assets['godot/'+role+'.glb']=made.get(key);
    }
    return names;
  }finally{exporting=false;}
}

export async function questFiles(take){
  const assets={'godot/Scenery.glb':scenery(take).bytes};
  const profile={quest:pack(take.data)};
  if(take.art)profile.cast=await models(take.art,assets);
  return {
    path:new URL('./kit/',import.meta.url),
    profile,
    files:['README.md','project.godot','Quest.tscn','Quest.gd','Hud.gd','Rules.gd'],
    assets
  };
}
