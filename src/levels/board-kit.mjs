import {inflateSync} from 'node:zlib';
import {encodePng} from '../png.mjs';
import {levelKind} from './kinds.mjs';

// Convert the same public frames the browser sees into small Godot
// textures. Six columns keep even the longest sheet below 1024 px.
function playerFiles(art,assets){
  if(!art)return {};
  const actions=art.actions.map(({edge,fps,holds,pixels},index)=>{
    const raw=inflateSync(Buffer.from(pixels,'base64'));
    const cols=Math.min(holds.length,6),width=edge*cols,height=edge*Math.ceil(holds.length/cols);
    const stride=1+width*4,scan=Buffer.alloc(height*stride);
    for(let i=0;i<holds.length;i++){
      const base=Math.floor(i/cols)*edge*stride+(i%cols)*edge*4+1;
      for(let j=0;j<edge;j++){
        const start=(i*edge+j)*edge*4;
        raw.copy(scan,base+j*stride,start,start+edge*4);
      }
    }
    const file='player_'+(index+1)+'.png';
    assets['godot/'+file]=encodePng(width,height,scan,4);
    return {file,edge,cols,holds,fps,frames:holds.reduce((a,b)=>a+b,0)};
  });
  return {actor:{slots:art.slots,actions}};
}

export function boardFiles({genre,art},world,settings){
  const assets={};
  const {paint,...rules}=settings;
  const {columns,height,visible}=levelKind(genre);
  const stealth=genre==='stealth';
  const extra=stealth?{tokens:world.keys,checkpoints:world.flags,paths:world.paths,neighbors:world.neighbors}:
    {ferries:world.ferries};
  const name=stealth?'Stealth':'Platform';
  return {
    path:new URL('./kit/',import.meta.url),
    profile:{...rules,...playerFiles(art,assets),columns,height,visible,total:world.total,map:world.map.map(row=>row.join('')),...extra},
    files:['project.godot','Level.tscn','Board.gd','Deck.gd',['Level.gd',name+'.gd'],['Rules.gd',name+'Rules.gd'],['README.md',name+'.md']],
    assets
  };
}
