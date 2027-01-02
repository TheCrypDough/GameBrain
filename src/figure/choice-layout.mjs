import {footprint,walkMap} from './stage-floor.mjs';
import {maxDressing,prop,props,readDressing,responses} from './stage-dressing.mjs';

// Propose a missing object in a clear space. Existing scenery stays on its
// marks. Test each side with both cast members before keeping a suggestion.
export function place(items,kind,side){
  const bases=items.filter(item=>item.kind!=='rug'&&item.y<120).map(footprint);
  const box=footprint(prop(kind));
  const radius=Math.hypot(box.hx,box.hz);
  for(const [offset,z] of [[180,-110],[235,-135],[150,-165],[255,-50],[210,55],[145,-100],[270,105]]){
    const x=side*offset;
    if(bases.every(b=>b.distance(x/100,z/100)>radius+.05))
      return prop(kind,x,z,'oak',-side*14);
  }
}

// A named action has a side. Never swap them just because the other
// arrangement is easier to walk. Keep existing object coordinates.
export function placeActions(items,pair,gap,wanted){
  const next=items.map(o=>({...o}));
  const notes=[];
  for(const [side,sign] of [['left',-1],['right',1]]){
    const kind=wanted[side];
    if(!Object.hasOwn(props,kind))throw Error('Choose one object for each action.');
    const existing=next.find(item=>item.role===side);
    if(existing?.kind===kind)continue;
    if(existing){
      existing.role='block';
      if(existing.response==='detail')delete existing.response;
    }
    let piece=next.find(item=>item.kind===kind&&item.x*sign>10&&item.y<120&&!['left','right'].includes(item.role));
    if(!piece){
      if(next.length>=maxDressing)throw Error('The set is full. Make room or choose an object already on that side.');
      piece=place(next,kind,sign);
      if(!piece)throw Error('Make space on the '+side+' side of the set.');
      next.push(piece);
      notes.push('Added '+props[kind].toLowerCase()+' on the '+side+'.');
    }else notes.push('Reused '+props[kind].toLowerCase()+' on the '+side+'.');
    if(!piece.response&&Object.hasOwn(responses,kind))piece.response='detail';
    piece.role=side;
  }
  const clean=readDressing(next);
  walkMap(clean,pair,gap);
  if(pair)walkMap(clean,pair,gap,'b');
  return {items:clean,notes};
}
