import {pack} from './track.mjs';
import {scenery} from '../levels/scenery.mjs';

export async function questFiles(take){
  return {
    path:new URL('./kit/',import.meta.url),
    profile:{quest:pack(take.data)},
    files:['README.md','project.godot','Quest.tscn','Quest.gd','Hud.gd','Rules.gd'],
    assets:{'godot/Scenery.glb':scenery(take).bytes}
  };
}
