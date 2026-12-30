// Used by the local editor and the review. Preserve row identity across
// edits and forks. Separate outlines can also share an exact chapter.
export function compareOrder(steps,before,catalog){
  const chapters=new Map(catalog.flat().map(x=>[x.id,x.chapter]));
  const keys=new Map(before.map(s=>[s.key,s]));
  const byChapter=new Map(before.filter(s=>s.revision).map(s=>[chapters.get(s.revision),s]));
  const matched=new Map(),taken=new Set();
  const pair=(step,prior)=>{
    if(!prior||taken.has(prior.key))return;
    matched.set(step.key,prior);
    taken.add(prior.key);
  };
  for(const step of steps)pair(step,keys.get(step.key));
  for(const step of steps)if(!matched.has(step.key)&&step.revision)pair(step,byChapter.get(chapters.get(step.revision)));
  const original=before.filter(x=>taken.has(x.key)).map(x=>x.key);
  const order=steps.filter(x=>matched.has(x.key)).map(x=>matched.get(x.key).key);
  const changes=new Map();
  for(const step of steps){
    const prior=matched.get(step.key),labels=[];
    if(!prior)labels.push('Added');
    else{
      if(order.indexOf(prior.key)!==original.indexOf(prior.key))labels.push('Moved');
      if(step.title!==prior.title||step.detail!==prior.detail)labels.push('Rewritten');
      if(step.revision!==prior.revision)labels.push('Chapter changed');
      if((matched.get(step.needs)?.key??step.needs)!==prior.needs)labels.push('New setup');
    }
    changes.set(step.key,{prior,position:prior?before.indexOf(prior)+1:null,labels});
  }
  return {changes,omitted:before.filter(x=>!taken.has(x.key))};
}

// Links are about the reader's order of discovery, not necessarily the
// chronology of the world. A flashback may deliberately reverse the order.
export function checkOrder(steps,links,medium){
  const at=new Map(steps.map((s,i)=>[s.key,i]));
  const linked=new Map(),notes=steps.map(()=>[]);
  const issue=(i,label,ref)=>notes[i].push({label,ref});
  for(const [i,step] of steps.entries()){
    if(step.revision){
      if(linked.has(step.revision))issue(i,'A chapter can only appear once.');
      linked.set(step.revision,i);
    }
    if(step.needs&&at.get(step.needs)>i)issue(i,'Setup comes later in beat '+(at.get(step.needs)+1)+'.');
  }
  for(const {revision,ref,medium:scope,name,issue:stale,before,needs} of links){
    if(scope!=='all'&&scope!==medium)continue;
    const i=linked.get(revision);
    if(i===undefined)continue;
    if(stale)issue(i,name+' · '+stale,ref);
    else if(before&&before!==revision){
      const earlier=linked.get(before);
      if(earlier===undefined)issue(i,name+' relies on “'+needs+'” in a chapter version outside this order.',ref);
      else if(earlier>i)issue(i,name+' comes before “'+needs+'” in beat '+(earlier+1)+'.',ref);
    }
  }
  return notes;
}
