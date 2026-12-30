import {dialogueCues} from './format.mjs';

// This is an edit to the ordinary scene draft. Private direction never
// goes through the action/dialogue editor, print view or audition links.
export function rewriteScene({get,trial,active,original,body,notes,go}){
  const panel=get('rewrite'),source=get('rule'),use=get('use');
  const words=get('wording'),who=get('speaker'),message=get('explain');
  const row=()=>trial.rows[Number(source.value)];
  const onPage=()=>use.value!=='notes';
  let draft='',undo=null,shown=false;
  function dirty(){return words.value!==draft||who.value!==''}
  function check(){
    const typed=dirty();
    source.disabled=use.disabled=typed;
    get('reset').hidden=!typed;
    get('try').disabled=!words.value.trim();
    get('replace').hidden=!onPage()||body.selectionEnd<=body.selectionStart;
    if(undo&&undo.field.value!==undo.after)undo=null;
    get('revert').hidden=!undo;
    get('again').hidden=body.value===original.body;
    if(get('after').textContent!==body.value){
      get('before').textContent=original.body;
      get('after').textContent=body.value;
    }
  }
  function prepare(){
    get('guide').textContent=row().guide;
    const speech=use.value==='speech';
    get('who').hidden=!speech;
    who.value='';
    get('prompt').textContent=speech?'What do they say instead of naming the feeling?':
      onPage()?'What can the camera see?':'What should the cast or director know?';
    get('try').textContent=speech?'Add dialogue':onPage()?'Add action':'Add private direction';
    draft=onPage()?'':row().guide;
    words.value=draft;
    message.textContent=onPage()?'Append to this scene or select a passage below to replace it.':'Only in private direction notes.';
    check();
  }
  function choose(){
    use.value=['setup','payoff','beat'].includes(row().topic)?'action':'notes';
    prepare();
  }
  function apply(replace){
    if(!shown||active().key!==trial.key)return;
    const field=onPage()?body:notes,text=words.value.trim();
    if(!text||!text.isWellFormed())return;
    let block=text;
    if(use.value==='speech'){
      const name=who.value.trim();
      const speech='@'+name+'\n'+text;
      if(!name||name.startsWith('@')||text.includes('\n')||dialogueCues(speech)[0]?.text!==text){
        message.textContent='Name the speaker and write one spoken line. Use action for stage directions.';
        return;
      }
      block=speech;
    }else if(onPage())block=text.split('\n').map(s=>s.trim()?'!'+s:'').join('\n');
    const before=field.value;
    const start=replace?field.selectionStart:before.length;
    const end=replace?field.selectionEnd:before.length;
    if(replace&&(field!==body||end<=start||!before.slice(start,end).trim())){
      message.textContent='Select the original passage on this page first.';
      return;
    }
    const prior=before.slice(0,start),rest=before.slice(end);
    const pad=where=>!where||where.endsWith('\n\n')?'':where.endsWith('\n')?'\n':'\n\n';
    const prefix=pad(prior);
    const suffix=!rest||rest.startsWith('\n\n')?'':rest.startsWith('\n')?'\n':'\n\n';
    const after=prior+prefix+block+suffix+rest;
    if(after.length>field.maxLength||!after.isWellFormed()){
      message.textContent='Shorten the new wording or check the selection. This field holds '+field.maxLength+' characters.';
      return;
    }
    field.value=after;
    field.setSelectionRange(start+prefix.length+block.length,start+prefix.length+block.length);
    undo={field,before,after,start,end};
    field.dispatchEvent(new Event('input'));
    prepare();
    message.textContent=field===notes?'Added to private direction notes.':'Draft changed. Compare the two pages or preview the scene.';
  }
  get('try').onclick=()=>apply(false);
  get('replace').onclick=()=>apply(true);
  get('again').addEventListener('toggle',()=>{if(get('again').open)get('again').scrollIntoView({block:'nearest'})});
  get('reset').onclick=prepare;
  get('revert').onclick=()=>{
    if(!shown||!undo||undo.after!==undo.field.value)return;
    const {field,before,start,end}=undo;
    undo=null;
    field.value=before;
    field.setSelectionRange(start,end);
    field.dispatchEvent(new Event('input'));
    message.textContent='Restored your earlier text.';
    check();
  };
  words.oninput=who.oninput=()=>{
    check();
    message.textContent=dirty()?'Add or discard this wording before changing the source.':'';
  };
  source.onchange=choose;
  use.onchange=prepare;
  for(const type of ['input','select','selectionchange'])
    body.addEventListener(type,()=>{if(shown)check()});
  notes.addEventListener('input',()=>{if(shown)check()});
  choose();
  return {
    dirty,
    show(edit){
      shown=edit&&active().key===trial.key;
      panel.hidden=!shown;
      if(shown)check();
    },
    open(){
      if(!shown)go();
      if(!source.disabled)source.focus({preventScroll:true});
      panel.scrollIntoView({block:'start'});
    },
    ready(){
      if(!dirty())return true;
      this.open();
      message.textContent='Add or discard the new wording first. Your scene edits are still here.';
      words.focus({preventScroll:true});
      return false;
    }
  };
}
