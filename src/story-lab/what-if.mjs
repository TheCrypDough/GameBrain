import {sceneFields,forecast} from './scene.mjs';
import {begin,tick,skip} from './rehearsal.mjs';

const fields={
  motive:['want','bridge'],pov:['pov'],voice:['voice','line'],knowledge:['pov','secret'],
  bond:['bridge','turn'],setup:['clue','reminder','echo','line'],
  payoff:['leftLater','rightLater','echo'],time:['opening','prose'],
  turn:['turn','bridge'],world:['pov','leftValue','rightValue'],theme:['theme','echo'],
  beat:['prose','opening','picture'],question:['theme','want']
};
const names={
  want:'Motivation',pov:'Point of view',voice:'Character voice',secret:'Secret',bridge:'Reason for the change',
  clue:'Clue',reminder:'After Skip',echo:'Returning clue',line:'Spoken line',prose:'Prose',opening:'Opening',
  leftLater:'Payoff A',rightLater:'Payoff B',leftValue:'World after A',rightValue:'World after B',
  leftReply:'Reply A',rightReply:'Reply B',turn:'Emotional turn',theme:'Theme',picture:'Shot',fact:'Story fact'
};
const shown=new Set(['clue','reminder','echo','line','leftLater','rightLater','leftValue','rightValue','opening']);
const label=key=>names[key]||sceneFields[key][0];

export function tryGuidance({lab,form,updatedScene,show,start,stop}){
  const root=lab.querySelector('[data-trial]');
  const rows=JSON.parse(root.dataset.trial);
  const find=name=>root.querySelector('[data-wi-'+name+']');
  const from=find('from'),to=find('to'),words=find('words'),apply=find('apply'),undo=find('undo');
  const status=find('status'),warning=find('warning'),save=find('save');
  const theater=lab.querySelector('[data-theater]');
  const field=key=>form.elements.namedItem(key);
  const row=()=>rows[Number(from.value)],target=()=>field(to.value);
  const fact=field('fact').value;
  const original=Object.fromEntries(Object.keys(sceneFields).map(key=>{
    const input=field(key);
    const value=input.tagName==='SELECT'?[...input.options].find(o=>o.defaultSelected)?.value:input.defaultValue;
    return [key,value??input.value];
  }));
  const pending=new Map(),stack=[];
  const key=()=>from.value+'/'+to.value;
  const latest=()=>stack.at(-1);
  function compare(){
    const input=target(),line=words.value.trim(),over=line.length>input.maxLength;
    const privacy=shown.has(to.value)?'Audience wording':'Production notes';
    const changed=input.value!==original[to.value];
    find('caption').textContent=changed?'Before this edit':'Now in the scene';
    find('current').textContent=(changed?original[to.value]:input.value)||'Empty';
    find('limit').textContent=privacy+' · '+line.length+' / '+input.maxLength+(over?' · Shorten before trying':'');
    find('limit').toggleAttribute('data-long',over);
    find('reset').hidden=!pending.has(key());
    apply.disabled=over||!line||!line.isWellFormed()||line===input.value.trim();
  }
  function select(){
    words.value=pending.get(key())??row().guide;
    status.textContent='';
    compare();
  }
  function choose(){
    const choices=fields[row().topic]??['prose'];
    to.replaceChildren(...choices.map(key=>{
      const arm=key.startsWith('left')?'left':key.startsWith('right')?'right':'';
      return new Option(label(key)+(arm?' · '+field(arm).value+(arm===field('film').value?' · Film':''):''),key);
    }));
    select();
  }
  function refresh(){
    const after=Object.fromEntries(Object.keys(original).map(k=>[k,field(k).value.trim()]));
    const {changed,revisit}=forecast(original,after,field('fact').value!==fact);
    find('changes').hidden=!changed.length;
    find('summary').textContent='Review '+changed.length+' change'+(changed.length===1?'':'s');
    find('diff').replaceChildren(...changed.map(k=>{
      const p=document.createElement('p'),title=document.createElement('strong');
      title.textContent=label(k);
      if(k==='fact')p.append(title,' → ',field(k).selectedOptions[0]?.textContent||'Choose a fact');
      else p.append(title,document.createElement('br'),original[k]||'Empty',' → ',after[k]||'Empty');
      return p;
    }));
    find('check').textContent=revisit.length?'Check next · '+revisit.slice(0,5).map(label).join(' · '):'';
    while(latest()&&field(latest().name).value!==latest().after)stack.pop();
    undo.hidden=!latest();
    if(latest())undo.textContent='Undo · '+label(latest().name);
    save.disabled=!changed.length;
    compare();
  }
  function set(name,value){
    field(name).value=value;
    field(name).dispatchEvent(new Event('input',{bubbles:true}));
  }
  from.onchange=choose;
  to.onchange=select;
  words.oninput=()=>{
    if(words.value===row().guide||words.value.trim()===target().value.trim())pending.delete(key());
    else pending.set(key(),words.value);
    compare();
    status.textContent='Choose Try in draft to use this wording.';
  };
  find('reset').onclick=()=>{pending.delete(key());select();words.focus()};
  apply.onclick=()=>{
    const name=to.value,after=words.value.trim();
    stack.push({name,after,before:target().value});
    pending.delete(key());
    set(name,after);
    status.textContent=label(name)+' changed in this draft.';
  };
  undo.onclick=()=>{
    const entry=latest();
    if(!entry||field(entry.name).value!==entry.after)return;
    stack.pop();
    set(entry.name,entry.before);
    status.textContent=label(entry.name)+' restored.';
  };
  form.addEventListener('input',event=>{
    if(['left','right','film'].includes(event.target.name)){
      const keep=to.value;
      choose();
      to.value=keep;
      select();
    }
    warning.textContent='';
    refresh();
  });
  const back=theater.querySelector('[data-wi-back]');
  for(const button of root.querySelectorAll('[data-wi-start]')){
    button.disabled=false;
    button.onclick=()=>{
      if(!ready())return;
      const scene=updatedScene();
      if(!scene){
        warning.textContent=form.querySelector('[data-draft-note]').textContent;
        return;
      }
      warning.textContent='';
      const path=button.dataset.wiStart;
      const act=begin(scene,'play');
      show(scene,path==='film'?null:path==='skip'?skip(scene,act):tick(scene,act,scene.handoff));
      if(path==='film')start('film');
      const focus=theater.querySelector(path==='film'?'[data-pause]':'[data-choice]');
      focus.focus({preventScroll:true});
      theater.scrollIntoView({block:'start'});
      if(focus.getBoundingClientRect().bottom>innerHeight)focus.scrollIntoView({block:'center'});
    };
  }
  back.onclick=()=>{
    stop();
    root.focus({preventScroll:true});
    root.scrollIntoView({block:'start'});
  };
  save.onclick=()=>form.requestSubmit();
  function ready(){
    if(!pending.size)return true;
    const [index,name]=pending.keys().next().value.split('/');
    from.value=index;
    choose();
    to.value=name;
    select();
    status.textContent='Try your wording or discard it before continuing.';
    words.focus();
    return false;
  }
  let busy=false;
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(busy||!ready())return;
    const body=new URLSearchParams(new FormData(form));
    busy=true;
    try{
      lab.inert=true;
      warning.textContent='';
      stop();
      const result=await fetch(form.action,{method:'POST',headers:{accept:'application/json'},redirect:'error',body});
      const reply=await result.json();
      if(!result.ok||reply.id!==body.get('id')){
        warning.textContent=reply.error||'Check the take before retrying.';
        return;
      }
      location.assign(new URL('../'+reply.id,new URL('.',form.action)).href);
    }catch{
      warning.textContent='Could not confirm the save. Check the connection and retry.';
    }finally{
      busy=false;
      lab.inert=false;
      if(warning.textContent)warning.scrollIntoView({block:'center'});
    }
  });
  choose();
  refresh();
}
