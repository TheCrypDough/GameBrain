import {levelKind} from './kinds.mjs';

export function boardFiles({genre},world,settings){
  const {paint,...rules}=settings;
  const {columns,height,visible}=levelKind(genre);
  const stealth=genre==='stealth';
  const extra=stealth?{tokens:world.keys,checkpoints:world.flags,paths:world.paths,neighbors:world.neighbors}:
    {ferries:world.ferries};
  const name=stealth?'Stealth':'Platform';
  return {
    path:new URL('./kit/',import.meta.url),
    profile:{...rules,columns,height,visible,total:world.total,map:world.map.map(row=>row.join('')),...extra},
    files:['project.godot','Level.tscn','Board.gd',['Level.gd',name+'.gd'],['Rules.gd',name+'Rules.gd'],['README.md',name+'.md']],
    assets:{}
  };
}
