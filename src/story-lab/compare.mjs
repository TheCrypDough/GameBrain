import {begin,tick,skip,choose} from './rehearsal.mjs';

// Compare beats, not timestamps. Each version has its own frame counts,
// chosen film ending and world state. Use the normal player transitions.
export function atCue(p,key){
  const film=begin(p,'film');
  if(key==='opening')return film;
  if(key==='clue'||key==='line')return tick(p,film,p.reveal);
  if(key==='echo')return tick(p,film,p.handoff);
  const play=begin(p,'play');
  if(key==='reminder')return skip(p,play);
  const control=tick(p,play,p.handoff);
  if(key==='left'||key==='right')return control;
  const path=choose(p,control,key.startsWith('left')?'left':'right');
  return key.endsWith('Later')?tick(p,path,p.reaction):path;
}

export function compareCues({lab,form,initial,updatedScene,show}){
  const find=s=>lab.querySelector(s);
  const bar=find('[data-compare-cue]'),cue=find('[data-cue]'),words=find('[data-cue-words]');
  const status=find('[data-note-status]'),undo=find('[data-undo-words]'),limit=find('[data-limit]');
  const choices=bar.querySelectorAll('button');
  const field=()=>form.elements.namedItem(cue.value);
  let prior=null;
  function refresh(){
    const input=field();
    if(words.value!==input.value)words.value=input.value;
    words.maxLength=input.maxLength;
    limit.textContent=words.value.length+' / '+input.maxLength+' · '+cue.selectedOptions[0].textContent;
    undo.hidden=!prior||prior.field!==input||input.value!==prior.replacement;
    for(const button of lab.querySelectorAll('[data-borrow]'))
      button.textContent='Try selected words · '+cue.selectedOptions[0].textContent;
    for(const choice of choices)choice.setAttribute('aria-pressed','false');
    status.textContent='';
  }
  function inspect(which){
    const scene=which==='saved'?initial:updatedScene();
    if(!scene){
      status.textContent=find('[data-draft-note]').textContent;
      return;
    }
    show(scene,atCue(scene,cue.value));
    if(which==='saved')find('[data-draft-note]').textContent='Showing the saved take. Saving uses your draft wording.';
    for(const choice of choices)choice.setAttribute('aria-pressed',String(which===choice.dataset.inspect));
    status.textContent=(which==='saved'?'Saved take':'Unsaved draft')+' · '+cue.selectedOptions[0].textContent;
    bar.scrollIntoView({block:'start'});
  }
  function replace(value){
    field().value=value;
    field().dispatchEvent(new Event('input',{bubbles:true}));
  }
  for(const choice of choices)choice.onclick=()=>inspect(choice.dataset.inspect);
  form.addEventListener('input',event=>{
    if(prior?.field===event.target&&prior.replacement!==event.target.value)prior=null;
    refresh();
  });
  find('[data-preview]').addEventListener('click',refresh);
  words.oninput=()=>replace(words.value);
  cue.onchange=()=>{refresh();inspect('draft')};
  undo.onclick=()=>{
    if(!prior||prior.field!==field()||field().value!==prior.replacement)return;
    const {original}=prior;
    prior=null;
    replace(original);
    inspect('draft');
  };
  for(const note of lab.querySelectorAll('[data-scene-note]')){
    const button=note.querySelector('[data-borrow]'),text=note.querySelector('[data-note-text]');
    button.hidden=false;
    button.onclick=()=>{
      const input=field();
      let selected=text.value.slice(text.selectionStart,text.selectionEnd).trim();
      if(input.tagName==='INPUT')selected=selected.replace(/\n/gu,' ');
      if(!selected||selected.length>input.maxLength||!selected.isWellFormed()){
        status.textContent='Select 1–'+input.maxLength+' characters for '+cue.selectedOptions[0].textContent+'.';
        status.scrollIntoView({block:'nearest'});
        return;
      }
      if(selected!==input.value){
        prior={field:input,original:input.value,replacement:selected};
        replace(selected);
      }
      inspect('draft');
    };
  }
  refresh();
  bar.hidden=false;
  find('[data-wording]').hidden=false;
}
