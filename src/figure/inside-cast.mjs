import {spokenFields} from './inside-talk.mjs';

// Choosing a candidate only previews it. A private source credit follows
// the applied words, separately from the direction of the unlocked path.
export function characterLines(spec,{el,story,include,words}){
  if(!include)return {source(){},sync(){},clear(){}};
  const entries=el('candidate'),use=el('use-words'),back=el('restore-words');
  const fields=Object.keys(spokenFields);
  const path=row=>spec.base+'/workspace/'+row.workflow+'/output/'+row.id;
  let rows=spec.castChoices,original=rows.find(r=>r.id===spec.speaker),prior;
  const selected=()=>rows[entries.selectedIndex];
  const exact=row=>include.checked&&fields.every(key=>story(key).value.trim()===row.words[key]);
  const source=()=>original&&exact(original)?original.id:undefined;
  const values=()=>Object.fromEntries([...fields,'gate'].map(key=>[key,story(key).value]));
  function sync(){
    const pick=selected();
    use.disabled=!pick||source()===pick.id;
    use.textContent=pick&&source()===pick.id?'Using these lines':fields.some(k=>story(k).value)?'Replace lines':'Use these lines';
    el('credited').hidden=!original||!include.checked;
    if(original){
      el('original').textContent=original.words.name+' ↗';
      el('original').href=path(original);
      el('credit-state').textContent=source()?'Original lines · credited in Studio':'Edited lines · source credit paused';
    }
    back.hidden=!prior;
  }
  function preview(){
    const pick=selected();
    el('pick').hidden=!pick;
    if(!pick){el('found').textContent='Save a character with an earlier choice and return line first.';return;}
    for(const key of fields.slice(1))el(key).textContent=pick.words[key];
    el('work').href=path(pick);
    sync();
  }
  function display(current){
    entries.replaceChildren();
    for(const row of rows){
      const when=new Date(row.created_at).toLocaleString(undefined,{dateStyle:'short',timeStyle:'short'});
      entries.add(new Option(row.words.name+' · '+when,row.id));
    }
    if(current&&rows.some(r=>r.id===current))entries.value=current;
    preview();
  }
  entries.onchange=()=>{el('inspect').open=true;preview();};
  el('load-lines').onclick=async()=>{
    const button=el('load-lines');
    button.disabled=true;
    try{
      const response=await fetch(location.pathname+'?cast=recent',{headers:{accept:'application/json'}});
      if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))throw Error();
      const data=await response.json();
      if(original&&!data.rows.some(r=>r.id===original.id))data.rows.push(original);
      rows=data.rows;
      el('found').textContent='Newest first. Your draft is unchanged.';
      display();
    }catch{el('found').textContent='Reopen this scene to check for characters.';}
    finally{button.disabled=false;}
  };
  function update(){
    include.dispatchEvent(new Event('input',{bubbles:true}));
    sync();
  }
  use.onclick=()=>{
    const pick=selected();
    if(!pick)return;
    prior={original,checked:include.checked,values:values()};
    original=pick;
    words({...pick.words,gate:story('gate').value});
    update();
    story('name').focus();
  };
  back.onclick=()=>{
    if(!prior)return;
    original=prior.original;
    words({...prior.values,gate:story('gate').value});
    include.checked=prior.checked;
    prior=null;
    update();include.focus();
  };
  // An undo of the cast selection should never discard subsequent typing.
  el('words').addEventListener('input',e=>{
    if(e.target.dataset.dialogue&&e.target!==story('gate'))prior=null;
  });
  display(spec.speaker);
  return {source,sync,clear(){original=undefined;prior=null;sync();}};
}
