import {moods,spoken,replies,singleLine} from './replies.mjs';
import {directReply} from './reply-client.mjs';
import {castDesk} from './cast-client.mjs';
import {storyDesk} from './story-client.mjs';
import {questGame} from './play.mjs';
import {readLevel,pack,unpack,places,initial,road,problem,options} from './track.mjs';
import {rehearse,routeResult} from './rehearse.mjs';
import {directTeam} from '../figure/crew-client.mjs';
import {connectLevel} from '../levels/files.mjs';

// Recompute whenever a creator keeps a field or changes the map. These
// summaries belong to the game. They never replace a specialist's words.
function predictions(box,data,items){
  let panel=box.parentElement.querySelector('[data-q-prediction]');
  if(!panel){
    panel=document.createElement('section');
    panel.dataset.qPrediction='';
    box.after(panel);
  }
  panel.replaceChildren();
  function row(tag,text){
    const node=document.createElement(tag);
    node.textContent=text;node.dir='auto';panel.append(node);
  }
  const changes=Object.fromEntries(items.map(({control,value})=>[control,value]));
  try{
    const sample=readLevel({...data,...changes});
    row('strong','Game check · '+sample.gateXP+' XP to leave');
    for(const end of ['first','second']){
      const {paid,missing,turns}=routeResult(sample,end);
      const other=routeResult(sample,end,'envoy');
      row('p',sample[end]+' · '+paid+' XP at home. '+(missing?
        'Needs '+missing+' more. Learn the other skill for 2 XP.':'Ready to leave.')+
        ' '+turns+' turns as '+sample.maker+', '+other.turns+' as '+sample.envoy+'.');
    }
    row('small','Includes the group’s changes and your protected settings. Each test starts with one skill before the reward. '+
      'Both classes can learn both skills for 2 XP each. '+sample.maker+' crafts for '+(sample.cost-1)+'. '+sample.envoy+' recruits for '+(sample.favor-1)+'. The game uses these rules even if a proposal describes something else.');
  }catch(e){
    row('strong','Check the proposed quest');
    row('p',e.message);
  }
}

const root=document.querySelector('[data-lv-game]');
const {data,previous,credits,offers,workflow,travelers}=JSON.parse(root.dataset.lvGame);
const fields=[...root.querySelectorAll('[data-q-field]')];
import {playSettings} from '../workspace/guide-settings.mjs';
const cast=castDesk(root,data,travelers,()=>{state();game.revise();});
const game=questGame(root,data,cast.figures);
playSettings(root,data,options,[
  ['World','theme memory'],['Trade','cost favor yield'],['Progression','xpA xpB gateXP']
],()=>game.readout(),'quest');
const el=key=>root.querySelector('[data-lv-'+key+']');
const q=k=>root.querySelector('[data-q-'+k+']');
const status=el('status'),idle=status.textContent;
const audition=q('ask-voice');
function auditionLink(){
  if(!audition)return;
  const cue=q('cue').value,unsaved=dirty();
  audition.hidden=unsaved||!singleLine(data,cue);
  q('save-voice').hidden=!unsaved;
  if(audition.hidden)audition.removeAttribute('href');
  else audition.href=root.dataset.project+'/content/voice/auditions?questCue='+previous+'.'+cue;
}
q('cue').addEventListener('change',auditionLink);
const team=directTeam({root,data,saved:credits,offers,refresh:sync,predictions,
  describe:(key,value)=>key.endsWith('Face')?moods[value]??'Automatic':spoken.includes(key)&&!value?'Game line':String(value),
  keepOnOpen:data.interlude?['first','second','aLine','bLine','echoA','echoB']:[]});
const desk=storyDesk({root,q,data,game,team,sync});
const original=JSON.stringify(data);
const dirty=()=>original!==JSON.stringify(data)||desk.sourceChanged()||cast.dirty()||team.dirty()||root.matches('[data-sounds-changed],[data-hints-changed],[data-color-changed]');

function fail(issue){
  el('error').textContent=issue;
  if(issue)el('error').scrollIntoView({block:'nearest'});
}
function state(){
  desk.update();cast.names();reply();
  const pending=dirty();auditionLink();
  status.textContent=pending?'Unsaved quest':idle;
  if(el('save'))el('save').disabled=!!previous&&!pending;
  if(el('deliver'))el('deliver').hidden=pending;
  if(el('set'))el('set').hidden=pending;
  q('results').replaceChildren();
}
const reply=directReply(q,data,cast.figures,offers,team,key=>{
  const field=fields.find(item=>item.dataset.qField===key);
  if(field)field.value=data[key];
  changed();
});
function sync(){
  for(const field of fields)field.value=data[field.dataset.qField];
  fail('');state();game.revise();mapControls();
}
function changed(){
  team.changed();state();game.revise();
  el('error').textContent=problem(data);
}
for(const field of fields){
  const key=field.dataset.qField;
  field.oninput=()=>{
    data[key]=typeof initial[key]==='number'?Number(field.value):field.value;
    changed();
    if(places.includes(key))mapControls();
  };
}
el('name').oninput=()=>{data.title=el('name').value;state();};
const marker=()=>Number(q('marker').value);
let moving=false;
function setMove(value){
  moving=value;q('position').setAttribute('aria-pressed',String(moving));
  q('position').textContent=moving?'Stop moving':'Move marker';
  game.position(marker(),moving?point=>{
    data.points[marker()]=point;changed();setMove(false);mapControls();
  }:null);
}
function mapControls(){
  const i=marker();
  for(const box of root.querySelectorAll('[data-q-name]'))box.hidden=Number(box.dataset.qName)!==i;
  [q('x').value,q('y').value]=data.points[i];
  const links=q('roads');links.replaceChildren();
  for(const [j,key] of places.entries()){
    if(j===i)continue;
    const label=document.createElement('label'),input=document.createElement('input');
    const id=road(i,j);
    input.type='checkbox';input.checked=data.roads.includes(id);
    input.onchange=()=>{
      data.roads=input.checked?[...data.roads,id].sort():data.roads.filter(s=>s!==id);
      changed();
    };
    label.append(input,document.createTextNode(data[key]));links.append(label);
  }
  if(moving)setMove(true);
}
q('position').onclick=()=>setMove(!moving);
q('map').ontoggle=()=>{if(!q('map').open)setMove(false);};
q('marker').onchange=mapControls;
for(const [axis,key] of ['x','y'].entries())q(key).oninput=()=>{
  data.points[marker()][axis]=Number(q(key).value);changed();
};
q('reset-map').onclick=()=>{
  data.points=structuredClone(initial.points);data.roads=[...initial.roads];changed();mapControls();
};
q('test').onclick=()=>{
  const results=q('results');
  results.replaceChildren();
  try{
    const level=readLevel(data);
    for(const hero of ['maker','envoy'])for(const end of ['first','second']){
      const sequence=rehearse(level,hero,end,hero==='maker'?'decline':'skip');
      const box=document.createElement('details'),header=document.createElement('summary'),body=document.createElement('p');
      header.textContent=data[hero]+' · '+data[end]+' · '+sequence.at(-1).after.xp+' XP';
      body.textContent=sequence.map(row=>row.label).join(' → ');
      const point=document.createElement('button');
      point.textContent='Play from decision';
      point.onclick=()=>{
        game.resume(sequence.slice(0,sequence.findIndex(r=>r.key===end)).map(r=>r.key));
        const field=q('map-view').hidden?q('journey'):q('map-view');
        field.focus({preventScroll:true});field.scrollIntoView({block:'center'});
        game.watch();
      };
      box.append(header,body,point);results.append(box);
    }
  }catch(e){results.textContent=e.message;}
};
const keyFor=id=>'gamebrain.quest.turns.'+id;
function carry(id){
  const moves=game.moves();
  if(!moves.length)return;
  try{sessionStorage.setItem(keyFor(id),JSON.stringify({moves,until:Date.now()+120000}));}catch{}
}
connectLevel(root,{travelers:cast.selection,story:desk.pin,soundChange:state,data,team,carry,previous,workflow,readLevel,pack,unpack,sync,fail,dirty,pause:game.pause,
  imported(){desk.imported();team.changed([],true);sync();}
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
  }catch{ /* Expired or unavailable session storage starts a fresh run. */ }
}
const variation=root.querySelector('[data-try-change]');
if(variation){
  const {key,value}=JSON.parse(variation.dataset.tryChange);
  data[key]=value;team.changed();sync();
  el('error').textContent=problem(data);
}
root.inert=false;
if(previous&&audition){
  const savedTurn='gamebrain.quest.audition';
  audition.onclick=event=>{
    if(dirty()||audition.hidden){event.preventDefault();return;}
    try{
      sessionStorage.setItem(savedTurn,JSON.stringify({id:previous,cue:q('cue').value,
        moves:game.moves(),until:Date.now()+2*60*60*1000}));
    }catch{ /* A session without storage can still audition the saved line. */ }
  };
  const target=location.hash.match(/^#reply\/([a-z]+)(?:\/([a-f0-9-]{36}))?$/u);
  if(target&&Object.hasOwn(replies,target[1])&&!dirty()){
    const [,cue,version]=target;
    try{
      const row=JSON.parse(sessionStorage.getItem(savedTurn));
      if(row?.id===previous&&row.cue===cue&&Number.isFinite(row.until)&&row.until>=Date.now()){
        sessionStorage.removeItem(savedTurn);
        if(Array.isArray(row.moves)&&row.moves.length<=2048)game.resume(row.moves);
      }
    }catch{ /* Keep the line available if the playtest is no longer readable. */ }
    q('direct').open=true;
    q('cue').value=cue;
    q('cue').dispatchEvent(new Event('change'));
    q('direct').scrollIntoView({block:'start'});
    if(version){
      q('library').dataset.reading=version;
      q('library').click();
    }else q('cue').focus({preventScroll:true});
  }
}
