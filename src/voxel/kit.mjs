import {islandSet} from './set.mjs';
import {side,height,water} from './track.mjs';
import {route,stand} from './walk.mjs';
import {vox} from '../blocks/vox.mjs';

export function islandFiles(take,world,settings){
  const check=route(world);
  if(check.issue)throw new Error(check.issue);
  const {bytes}=islandSet(world);
  return {
    path:new URL('./kit/',import.meta.url),
    profile:{...settings,side,height,water,metres:.5,
      points:world.points.map(p=>({label:p.label,at:stand(p)})),
      blocks:Buffer.from(world.volume.data).toString('base64'),
      route:check.actions},
    files:['README.md','project.godot','Island.tscn','Island.gd','Rules.gd','Hud.gd'],
    assets:{'godot/Scenery.glb':bytes,'island.vox':vox(world.volume)}
  };
}
