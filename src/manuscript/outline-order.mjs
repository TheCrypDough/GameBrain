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


// The writers see only the selected beats. Replay a distant move as a
// single insertion into the full outline, never a swap of two chapters.
// Indices are relative to the first selected position in the saved draft.
export function proposalSequence({beats,move},order){
  const keys=beats.map(beat=>beat.key).join('');
  if(!beats[0].number)return [...order].map(key=>keys.indexOf(key));
  const first=beats[0].number;
  const sequence=Array.from({length:beats.at(-1).number-first+1},(_,i)=>i);
  const from=beats[keys.indexOf(move)].number-first;
  const to=beats[order.indexOf(move)].number-first;
  sequence.splice(to,0,...sequence.splice(from,1));
  return sequence;
}

export function proposedPosition(outline,order,key,start){
  const index=order.indexOf(key);
  if(!outline.beats[0].number)return start+index+1;
  const n=outline.beats.find(beat=>beat.key===key).number;
  return start+1+proposalSequence(outline,order).indexOf(n-start-1);
}

// For every feasible action, check the omitted beats too. No title,
// dependency or manuscript text from those beats leaves this process.
export function firstBrokenSetup(steps,start,indices){
  const before=new Map(steps.map((step,i)=>[step.key,i]));
  const after=new Map(before);
  indices.forEach((i,offset)=>after.set(steps[start+i].key,start+offset));
  const i=steps.findIndex(({key,needs})=>needs&&before.get(needs)<before.get(key)&&after.get(needs)>after.get(key));
  if(i!==-1)return {before:before.get(steps[i].needs),after:i};
}


// Keep the actor, reveal and adjacent choice in the visible action.
// Letters remain the stable, language-neutral record of a proposal.
export function arcAction(outline,order){
  const {beats,move}=outline;
  const before=beats.findIndex(beat=>beat.key===move),after=order.indexOf(move);
  const focus=beats[before];
  const stay=before===after;
  const earlier=stay?before<beats.length-1:after<before;
  const other=beats[stay?before+(earlier?1:-1):after];
  const place=stay?'Keep “'+focus.title+'” at beat '+focus.number:
    'Move “'+focus.title+'” from beat '+focus.number+' to '+other.number;
  return place+(earlier?', before “':', after “')+other.title+'”';
}
