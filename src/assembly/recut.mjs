import {picturePass} from './picture-pass.mjs';
import {compareMovies,sendQuestions} from '../joins/crew-client.mjs';
import {locateTrim} from '../content-clock.mjs';

const room=document.querySelector('[data-rc-desk]');
const find=name=>room.querySelector('[data-rc-'+name+']');
const get=name=>room.querySelector('[data-jt-'+name+']');
const setup=JSON.parse(room.dataset.config);
sendQuestions(get('ask-form'),get,setup,setup,id=>'?trial='+setup.subject+'&discussion=mission.'+id+'#sequence-team');

const source=Array.from(room.querySelectorAll('[data-cs-shot]'));
const strip=source[0].parentNode;
const seek=room.querySelector('[data-cs-seek]');
const original=source.map((_,i)=>i);
for(const [i,item] of source.entries())item.dataset.placement=String(i+1);
const trims=source.map(row=>({from:+row.dataset.start,to:+row.dataset.end}));
const switchA=find('a'),switchB=find('b'),save=find('save'),title=find('title');
const moves=[...room.querySelectorAll('[data-rc-option]')];
const {aim,shot,fps}=find('setup').elements;
const initial=[aim,shot,fps].map(el=>Array.from(el.options).find(o=>o.defaultSelected).value);
const last=shot.options[shot.options.length-1];
let order=original,alternate,dispose=picturePass(find('view')),pending=false;
const print=find('print');
const extra=save.elements.tracks;
const compare=print&&compareMovies(print,print,{
  query:'order',labels:['Original','Alternate'],
  ready(){
    const play=room.querySelector('[data-cs-play]');
    if(play.textContent==='Pause')play.click();
    find('pass').hidden=true;
    find('print-start').hidden=true;
  },
  reset(){find('pass').hidden=false;find('print-start').hidden=false;}
});
if(find('return'))find('return').onclick=()=>{
  compare();
  switchB.focus();
};
function syncPair(){
  if(!print)return;
  compare?.();
  print.hidden=save.hidden;
  print.elements.choice.value=save.elements.choice.value;
  print.elements.tracks.value=extra.value;
  if(score){
    score.hidden=extra.value==='keep';
    get('compare').textContent=score.hidden?'Hear both cuts in Bloodshot':'Compare without extras';
  }
  find('track-info').textContent=extra.value==='keep'?
    'Both versions keep extra tracks at their original times. Check sync.':'Both versions use clip sound only.';
}
extra.onchange=syncPair;
const score=find('score');
if(score){
  score.onclick=()=>{
    if(get('compare').disabled)return;
    extra.value='keep';
    syncPair();
    get('compare').click();
    get('cancel').focus({preventScroll:true});
  };
}

let named=false;
title.oninput=()=>{named=!!title.value.trim();};

function show(next,reset=false){
  if(pending)return;
  let at=+seek.value;
  if(reset)at=0;
  else if(find('follow').checked){
    const {index,offset}=locateTrim(order.map(i=>trims[i]),at);
    const same=next.indexOf(order[index]);
    at=next.slice(0,same).reduce((n,i)=>n+trims[i].to-trims[i].from,offset);
  }
  dispose();
  order=next;
  strip.replaceChildren(...next.map(i=>source[i]));
  const base=order===original;
  switchA.setAttribute('aria-pressed',String(base));
  switchB.setAttribute('aria-pressed',String(!base));
  save.hidden=base;
  syncPair();
  dispose=picturePass(find('view'),at);
}
switchA.onclick=()=>show(original);
switchB.onclick=()=>alternate?show(alternate):pick(moves[0].dataset.rcOption);

function pick(key,credit=''){
  if(pending)return;
  const button=moves.find(m=>m.dataset.rcOption===key);
  find('credit').textContent=credit;
  if(key==='keep'){show(original,true);return;}
  if(!button)return;
  alternate=button.dataset.order.split(',').map(Number);
  switchB.disabled=false;
  if(setup.practice)switchB.textContent='B · '+button.querySelector('span').textContent;
  for(const el of moves)el.setAttribute('aria-pressed',String(el===button));
  save.elements.choice.value=key;
  if(!named)title.value=button.querySelector('span').textContent;
  find('status').textContent='';
  show(alternate,true);
}
for(const button of moves)button.onclick=()=>pick(button.dataset.rcOption);
for(const button of room.querySelectorAll('[data-rc-try]')){
  button.onclick=()=>{
    if(pending)return;
    const people=[...button.closest('.jt-choice').querySelectorAll('article strong:first-child')].map(person=>person.textContent);
    pick(button.dataset.rcTry,people.join(', ')+' · '+button.closest('.jt-choice').querySelector('h3').textContent);
    const active=order===original?switchA:switchB;
    active.focus({preventScroll:true});
    active.scrollIntoView({block:'start'});
  };
}

function changed(){
  const lock=aim.value==='control';
  if(lock&&last.selected)shot.selectedIndex=shot.options.length-2;
  last.disabled=lock;
  find('hold').hidden=!lock;
  const dirty=aim.value!==initial[0]||shot.value!==initial[1]||fps.value!==initial[2];
  find('remake').hidden=!dirty;
  find('orders').hidden=dirty;
  room.querySelector('#sequence-team').hidden=dirty;
  room.querySelector('a[href="#sequence-team"]').hidden=dirty;
  if(dirty){
    if(order!==original)show(original);
    switchB.disabled=true;
    find('credit').textContent='Update options to use this direction.';
  }else{
    switchB.disabled=!alternate&&!(setup.practice&&moves.length);
    find('credit').textContent='';
  }
}
find('setup').onchange=changed;
changed();
function freeze(value){
  pending=value;
  for(const item of [aim,shot,fps,title,...moves,find('create'),...save.querySelectorAll('select'),switchA,switchB])
    item.disabled=value;
}
save.onsubmit=async event=>{
  event.preventDefault();
  if(pending||save.hidden||order===original)return;
  const body=new URLSearchParams(new FormData(save)),status=find('status');
  freeze(true);
  if(print)print.inert=true;
  status.textContent='Saving the alternate…';
  try{
    const response=await fetch(save.action,{method:'POST',body,redirect:'error',headers:{Accept:'application/json'}});
    const data=await response.json();
    if(!response.ok||!data.path)throw new Error(data.error||'Check the source cut and try again.');
    location.assign(data.path);
  }catch(error){
    status.textContent=error instanceof TypeError||error instanceof SyntaxError?'Check the Studio connection, then try again.':error.message;
    freeze(false);
    if(print)print.inert=false;
  }
};
aim.disabled=shot.disabled=fps.disabled=false;
room.inert=false;
window.addEventListener('pageshow',event=>{if(event.persisted&&pending)location.reload();});
