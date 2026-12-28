import {scenery} from '../levels/scenery.mjs';
import {metres,radius} from './physics.mjs';
import {columns,height,yawFor} from './track.mjs';
import {skies} from './palette.mjs';

export function courseFiles(take,world,settings){
  const {paint,...rules}=settings;
  return {
    path:new URL('./kit/',import.meta.url),
    profile:{...rules,columns,height,metres,radius,yaw:yawFor(rules.heading),sky:skies[rules.theme],
      map:world.map.map(row=>row.join('')),beacons:world.beacons,blocks:world.blocks},
    files:['README.md','project.godot','Course.tscn','Course.gd','Rules.gd','Hud.gd'],
    assets:{'godot/Scenery.glb':scenery(take,{live:true}).bytes}
  };
}
