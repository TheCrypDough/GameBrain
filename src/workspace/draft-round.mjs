// A reviewer gets the draft. The first person receives that same text
// and a single recommendation. All three assignments remain editable.
export function draftRound(writer,reviewer){
  return {
    steps:['@'+writer,'@'+reviewer,'@'+writer],
    responses:['make','choice','make'],
    directions:[
      'Write a first version for the stated purpose and audience.',
      'Read the draft. Recommend one specific change from your specialty and explain the cost.',
      'Revise the draft using the recommendation where it fits. Keep the original meaning and constraints.'
    ]
  };
}

export function isDraftRound(steps,types){
  return steps.length===3&&steps[0]===steps[2]&&steps[0]!==steps[1]&&steps.every(key=>key.startsWith('@'))&&
    types?.length===3&&types[0]==='make'&&types[1]==='choice'&&types[2]==='make';
}

export const roundTitle='Draft, review, revise';
export const roundPlan={
  title:roundTitle,
  ask:'What should the first person write? Include the audience, the job it needs to do and anything that must stay true.',
  check:'In the Producer room review both handoffs. Compare the two drafts and decide what to keep.'
};

export function setupRound(panel,people,apply,initial){
  const el=key=>panel.querySelector('[data-round-'+key+']');
  const writer=el('writer'),reviewer=el('reviewer'),summary=el('preview'),use=el('use');
  const sorted=[...people].sort(([,a],[,b])=>a.name.localeCompare(b.name));
  function fill(select,except,query=''){
    const was=select.value;
    const list=sorted.filter(([id,person])=>id!==except&&
      (person.name+' '+id).toLowerCase().includes(query.trim().toLowerCase()));
    select.replaceChildren(...list.map(([id,person])=>new Option(person.name,id)));
    if(list.some(([id])=>id===was))select.value=was;
    select.disabled=!list.length;
  }
  function refresh(){
    const first=people.get(writer.value),second=people.get(reviewer.value);
    use.disabled=!first||!second||writer.value===reviewer.value;
    summary.textContent=use.disabled?'No match. Try a shorter search.':
      first.name+' writes. '+second.name+' recommends one change. '+first.name+' revises using both.';
  }
  function choose(){
    el('find-reviewer').value='';
    fill(reviewer,writer.value);
    const peer=people.get(writer.value)?.peerId;
    if(peer&&people.has(peer))reviewer.value=peer;
    refresh();
  }
  el('find-writer').oninput=event=>{
    fill(writer,'',event.target.value);
    choose();
  };
  el('find-reviewer').oninput=event=>{
    fill(reviewer,writer.value,event.target.value);
    refresh();
  };
  for(const name of ['find-writer','find-reviewer']){
    el(name).onkeydown=event=>{
      if(event.key==='Enter'&&!event.isComposing){
        event.preventDefault();
        (name==='find-writer'?writer:reviewer).focus();
      }
    };
  }
  writer.onchange=choose;
  reviewer.onchange=refresh;
  use.onclick=()=>{
    if(use.disabled)return;
    panel.open=false;
    apply(draftRound(writer.value,reviewer.value));
  };
  fill(writer);
  if(people.has(initial))writer.value=initial;
  choose();
}
