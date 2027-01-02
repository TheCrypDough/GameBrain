import {picturePass} from './picture-pass.mjs';

// Only one player consumes the pinned source. Keep the requested timeline
// time across a shorter ending. Scrubbing or playing sets a new position.
const page=document.querySelector('[data-as-pair]');
const all=key=>[...page.querySelectorAll('[data-as-'+key+']')];
const get=key=>all(key)[0];
const views=all('view'),players=all('watch'),cue=get('changes'),status=get('where');
const seek=players.map(p=>p.querySelector('[data-cs-seek]'));
let side=0,close,held=null;
function show(i,ms){
  close?.();
  side=i;
  for(const [j,button] of views.entries()){
    button.setAttribute('aria-pressed',String(i===j));
    players[j].hidden=i!==j;
  }
  const at=Math.min(ms,+seek[i].max);
  held=ms>at?ms:null;
  close=picturePass(players[i],at);
  const letter=side?'B':'A';
  status.textContent=held===null?letter+' · '+(at/1000).toFixed(3)+' s':
    letter+' has ended here. Showing the last moment. Switch back to return to '+(ms/1000).toFixed(3)+' s.';
}
function moving(){held=null;status.textContent=''}
for(const [i,button] of views.entries()){
  button.onclick=()=>{if(i!==side)show(i,held??Number(seek[side].value))};
  for(const b of players[i].querySelectorAll('[data-cs-shot],[data-cs-play]'))b.addEventListener('click',moving);
  seek[i].addEventListener('input',moving);
}
function links(){
  const {ask,post}=cue.selectedOptions[0].dataset;
  get('ask').href=ask;
  get('discussion').hidden=!post;
  if(post)get('discussion').href=post;
}
function jump(lead=0){
  links();
  const at=Math.max(0,Number(cue.value)-lead);
  show(side,at);
}
if(cue){
  cue.onchange=()=>jump();
  get('jump').onclick=()=>jump();
  get('lead').onclick=()=>jump(1000);
  for(const [i,button] of all('go').entries())button.onclick=()=>{
    cue.selectedIndex=i;
    jump();
    cue.focus();
    get('jump').scrollIntoView({block:'center'});
  };
}
for(const button of all('try'))button.onclick=()=>{
  cue.value=get('time').dataset.asTime;
  links();
  const i=Number(button.dataset.asTry);
  show(i,Number(button.dataset.ms));
  views[i].focus({preventScroll:true});
  views[i].scrollIntoView({block:'start'});
};
if(get('combine')){
  const boxes=all('take');
  function count(){
    const n=boxes.filter(b=>b.checked).length;
    get('howmany').textContent=n?n+' from B':'Keep A';
    get('combined').disabled=!n;
    get('reset').disabled=!n;
  }
  get('combine').onchange=count;
  get('reset').onclick=()=>{for(const b of boxes)b.checked=false;count();boxes[0].focus()};
  window.addEventListener('pageshow',count);
  count();
}
if(cue)links();
show(0,cue?Number(cue.value):0);
