function difference(a,b){
  const names=side=>side.map(s=>s.item.code).sort().join(',');
  if(names(a)!==names(b))return 'Variant changed';
  const files=side=>side.map(s=>s.item.entry).sort().join(',');
  if(files(a)!==files(b))return 'Register version changed';
  const cues=side=>JSON.stringify(side.map(s=>[s.item.entry,s.item.cue]).sort((a,b)=>a[0].localeCompare(b[0])));
  return cues(a)!==cues(b)?'Direction changed':null;
}

// Compare consecutive appearances of a registered asset, even if an insert
// or a reverse angle in between never uses that asset.
export function changesBetween(shots){
  const prior=new Map(),changes=[];
  for(const shot of shots){
    for(const [code,group] of shot.groups){
      const before=prior.get(code);
      prior.set(code,shot);
      if(!before)continue;
      const previous=before.groups.get(code);
      const reason=difference(previous,group);
      if(!reason)continue;
      changes.push({code,reason,from:before,to:shot,previous,group});
    }
  }
  return changes;
}
