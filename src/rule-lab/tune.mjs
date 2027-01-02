import {start} from './boot.mjs';
import {challenge,fieldsFor} from './starter.mjs';

const root=document.querySelector('[data-rp-tune]');
const key=root.dataset.rpTune;
const tune=root.querySelector('[data-rp-adjust]'),save=root.querySelector('[data-rp-save]');
const message=root.querySelector('[data-rp-feedback]'),summary=root.querySelector('[data-rp-facts]');
const apply=tune.querySelector('[type=submit]'),keep=save.querySelector('button');
const trial=root.querySelector('#trial');
const fields=fieldsFor(key);
function values(){
  return Object.fromEntries(fields.map(({name,min})=>{
    const input=tune.elements.namedItem(name);
    return [name,min===undefined?input.value:input.valueAsNumber];
  }));
}
let stop;
function replay({game,facts},focus){
  const node=root.querySelector('template').content.firstElementChild.cloneNode(true);
  node.dataset.gbPlay=JSON.stringify(game);
  keep.disabled=true;
  stop?.();
  trial.replaceChildren(node);
  stop=start(node);
  for(const [name,value] of Object.entries(game.settings))tune.elements.namedItem(name).value=value;
  summary.replaceChildren(...Object.values(facts).map(fact=>{
    const p=document.createElement('p');
    p.textContent=fact;
    return p;
  }));
  message.textContent=focus?'New rules in play.':'';
  save.elements.fields.value=JSON.stringify(game.settings);
  apply.disabled=true;
  keep.disabled=false;
  if(focus){
    trial.focus({preventScroll:true});
    if(root.querySelector('.rp-jump').getClientRects().length)trial.scrollIntoView({block:'start'});
  }
}
function edited(){
  keep.disabled=true;
  apply.disabled=false;
  message.textContent='Apply the changes to update the game and brief.';
}
tune.addEventListener('input',edited);
tune.addEventListener('change',edited);
tune.onsubmit=event=>{
  event.preventDefault();
  let result;
  try{result=challenge(key,values());}
  catch(error){message.textContent=error.message;return;}
  replay(result,true);
};
const first=challenge(key,JSON.parse(root.querySelector('template').content.firstElementChild.dataset.gbPlay).settings);
tune.onreset=event=>{event.preventDefault();replay(first,true);};
save.onsubmit=event=>{
  const current=values(),applied=JSON.parse(save.elements.fields.value);
  if(keep.disabled||fields.some(({name})=>current[name]!==applied[name])){
    event.preventDefault();
    edited();
  }
};
replay(first,false);
// Keep first paint read-only until the player and its input handlers are ready.
for(const field of tune.querySelectorAll('input,[type=reset]'))field.disabled=false;
