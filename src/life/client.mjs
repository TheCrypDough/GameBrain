import {household} from './play.mjs';
import {readLevel,pack,unpack,options} from './track.mjs';
import {directTeam} from '../figure/crew-client.mjs';
import {connectLevel} from '../levels/files.mjs';

const root=document.querySelector('[data-lv-game]');
const {data,previous,credits,offers,workflow}=JSON.parse(root.dataset.lvGame);
const fields=[...root.querySelectorAll('[data-life-key]')];
import {playSettings} from '../workspace/guide-settings.mjs';
const game=household(root,data);
playSettings(root,data,options,[
  ['Day','home hour supply goal'],['Residents','first second moodA moodB'],
  ['Routine','priority retry outage interval']
],()=>game.readout(),'life');
const el=key=>root.querySelector('[data-lv-'+key+']');
const status=el('status'),idle=status.textContent;
const team=directTeam({root,data,saved:credits,offers,refresh:sync});
const initial=JSON.stringify(data);
const dirty=()=>initial!==JSON.stringify(data)||team.dirty()||root.matches('[data-sounds-changed],[data-hints-changed],[data-color-changed]');

function fail(issue){
  el('error').textContent=issue;
  if(issue)el('error').scrollIntoView({block:'nearest'});
}
function state(){
  const pending=dirty();
  status.textContent=pending?'Unsaved household rules':idle;
  if(el('save'))el('save').disabled=!!previous&&!pending;
  if(el('deliver'))el('deliver').hidden=pending;
  if(el('set'))el('set').hidden=pending;
}
function sync(){
  for(const field of fields)field.value=data[field.dataset.lifeKey];
  fail('');state();game.revise();
}
for(const field of fields){
  const key=field.dataset.lifeKey;
  field.oninput=()=>{
    data[key]=typeof options[key]?.[1][0]==='number'?Number(field.value):field.value;
    team.changed();state();game.revise();
  };
}
el('name').oninput=()=>{data.title=el('name').value;team.changed();state();};
// A version save navigates to its own URL. Carry just the moves in this
// tab for that navigation. Neither resident names nor crew data enter storage.
const keyFor=id=>'gamebrain.household.moves.'+id;
function carry(id){
  const moves=game.moves();
  if(!moves.length)return;
  try{
    sessionStorage.setItem(keyFor(id),JSON.stringify({moves,until:Date.now()+120000}));
  }catch{ /* Studio also supports users who disable browser storage. */ }
}
connectLevel(root,{soundChange:state,data,team,carry,previous,workflow,readLevel,pack,unpack,sync,fail,dirty,pause:game.pause,photograph:game.photograph,
  imported(){team.changed([],true);sync();}
});
sync();
if(previous){
  try{
    const raw=sessionStorage.getItem(keyFor(previous));
    if(raw){
      sessionStorage.removeItem(keyFor(previous));
      const {until,moves}=JSON.parse(raw);
      if(Number.isFinite(until)&&until>=Date.now())game.resume(moves);
    }
  }catch{ /* A blocked or expired handoff opens the saved design at the start. */ }
}
const variation=root.querySelector('[data-try-change]');
if(variation){
  const {key,value}=JSON.parse(variation.dataset.tryChange);
  data[key]=value;team.changed();sync();
}
root.inert=false;
