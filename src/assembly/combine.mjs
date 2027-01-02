import {StudioError} from '../studio-fields.mjs';

// Use one timeline throughout. A choice brings the complete shot from B,
// even when several of A's shot boundaries cross it. The end is a single
// choice so an extension can never introduce a gap.
function timeline(shots){
  let head=0;
  return shots.map((shot,i)=>{
    const start=head;
    head+=shot[2]-shot[1];
    return {start,end:head,number:i+1,shot};
  });
}
export function alternatives(left,right,changes){
  const a=timeline(left),b=timeline(right),end=a.at(-1).end;
  const firstBeyond=b.findIndex(item=>item.end>end);
  const choices=b.filter(item=>item.end<=end&&changes.some(c=>c.b===item.number))
    .map(({number,start,end})=>({key:String(number),first:number,last:number,start,end}));
  if(firstBeyond!==-1)choices.push({key:'end',first:firstBeyond+1,last:b.length,start:b[firstBeyond].start,end:b.at(-1).end});
  else if(end>b.at(-1).end)choices.push({key:'end',start:b.at(-1).end,end});
  return choices;
}

export function combineShots(left,right,choices,keys){
  const use=choices.filter(item=>keys.includes(item.key));
  if(!use.length||use.length!==keys.length)throw new StudioError('Select each shot or ending once.');
  const shots=[],a=timeline(left);
  function keep(from,to){
    for(const {start,end,number,shot} of a){
      const lo=Math.max(start,from),hi=Math.min(end,to);
      if(hi<=lo)continue;
      if(hi-lo<100)throw new StudioError('That leaves less than 0.1 s of A shot '+number+
        '. Include the adjoining shot from B or keep A there.');
      shots.push([shot[0],shot[1]+lo-start,shot[1]+hi-start,...shot.slice(3)]);
    }
  }
  let cursor=0;
  for(const {first,last,start,end} of use){
    keep(cursor,start);
    if(first)shots.push(...right.slice(first-1,last));
    cursor=end;
  }
  keep(cursor,a.at(-1).end);
  return {shots,use};
}
