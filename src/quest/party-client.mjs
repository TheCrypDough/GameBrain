import {atlas,tile} from './atlas.mjs';
import {places} from './track.mjs';
import {opportunities,directions,tieBreaker} from './party-rules.mjs';

const get=name=>document.querySelector('[data-pq-'+name+']');
const canvas=get('map'),draw=atlas(canvas);
const {data,rules,...first}=JSON.parse(get('state').dataset.pqState);
const colors=['#ffd052','#87edcf','#f899b8','#a8caff'];
const label=seat=>'P'+(seat+1),set=(name,text)=>{get(name).textContent=text;};
const url=location.pathname+'/live';
let room=first,seat=-1,token='',failed=null,pending=false,background=null,timer;
const current=()=>seat<0?{}:{seat,token};

function actionButton(text,run){
  const b=document.createElement('button');
  b.type='button';b.textContent=text;b.onclick=run;
  return b;
}
function map(group,player){
  draw(data,player,seat<0?-2:-1);
  const g=canvas.getContext('2d');
  for(const [at,[u,v]] of data.points.entries()){
    const present=group.heroes.map((m,i)=>m.here===at?i:-1).filter(i=>i!==-1);
    for(const [n,i] of present.entries()){
      const x=u*tile+(n-(present.length-1)/2)*40,y=v*tile-59;
      g.beginPath();g.arc(x,y,19,0,2*Math.PI);g.fillStyle=colors[i];g.fill();
      g.lineWidth=4;g.strokeStyle=i===seat?'#fff':'#202824';g.stroke();
      g.font='bold 20px system-ui';g.textAlign='center';g.fillStyle='#0d1e1d';g.fillText(label(i),x,y+7);
    }
  }
}
function team({group,occupied}){
  const entries=group.heroes.map((player,i)=>{
    const card=document.createElement('div');
    card.className='pq-member pq-player-'+i+(seat===i?' pq-you':'');
    const title=document.createElement('strong'),where=document.createElement('span'),bag=document.createElement('span');
    title.textContent=label(i)+' · '+(player.hero?data[player.hero]:'Choose class');
    where.textContent=(player.finished?'Across':data[places[player.here]])+' · '+player.xp+' XP';
    bag.textContent=[seat===i?'You':occupied[i]?'Playing':'Free',
      player.stock+' '+data.supply,group.votes[i]?'✓ '+data[group.votes[i]]:''].filter(Boolean).join(' · ');
    card.append(title,where,bag);
    return card;
  });
  get('team').replaceChildren(...entries);
}
function seats(){
  const enter=get('enter');
  const buttons=seat>=0?[actionButton('Switch seats',()=>submit({op:'release',...current()}))]:
    room.occupied.map((busy,i)=>{
      const b=actionButton((busy?'Playing · ':'Join ')+label(i),()=>submit({op:'take',seat:i}));
      b.disabled=busy;b.dataset.pqSeat=i;return b;
    });
  enter.replaceChildren(...buttons);
}
function showMoves(list,step){
  const node=get('choices'),items=[];
  for(const travel of [false,true]){
    const actions=list.filter(a=>a.key.startsWith('go')===travel);
    if(!actions.length)continue;
    if(travel){
      const h=document.createElement('h3');h.textContent='Travel to';items.push(h);
    }
    const row=document.createElement('div');row.className='pq-choices';
    for(const {key,label,blocked} of actions){
      const b=actionButton(label+(blocked?' · '+blocked:''),()=>submit({
        op:'move',action:key,expect:step,message:crypto.randomUUID(),...current()
      }));
      if(!travel)b.className='pq-main';
      b.dataset.pqAct=key;b.disabled=!!blocked;row.append(b);
    }
    items.push(row);
  }
  node.replaceChildren(...items);
}
function render(){
  const focused=document.activeElement?.dataset??{};
  const {step,group,feed}=room;
  const player=group.heroes[Math.max(0,seat)];
  const won=group.heroes.every(m=>m.finished);
  const {line,goal}=directions(data,group,Math.max(0,seat),rules);
  set('who',seat<0?'Watching':label(seat)+' · '+data[places[player.here]]);
  set('step','Move '+step);
  set('goal',won?'Party across the pass':seat<0?'Choose a free seat':goal);
  set('bag',seat<0?'All '+group.heroes.length+' players vote. Switch seats to rehearse alone.':
    [player.hero&&data[player.hero],player.xp+' / '+data.gateXP+' XP',player.stock+' '+data.supply,
      player.key&&data.tool,player.friend&&data.ally,player.route&&!player.end&&data.item].filter(Boolean).join(' · '));
  const ending=player.end;
  set('speaker',seat>=0||won?line.speaker:'Party quest');
  set('line',seat>=0||won?line.text:data.offer);
  set('vote',ending?'Party decision · '+data[ending]:group.finder!==null?
    group.votes.filter(Boolean).length+' / '+group.votes.length+' voted · '+label(tieBreaker(group,rules))+' breaks ties':'');
  seats();team(room);map(group,player);
  showMoves(seat<0?[]:opportunities(data,group,seat,rules),step);
  get('feed').replaceChildren(...feed.map(entry=>{
    const row=document.createElement('li');
    row.textContent=entry.step+' · '+label(entry.seat)+' · '+entry.label;
    return row;
  }));
  if(focused.pqAct||focused.pqSeat){
    const next=Array.from(get('state').querySelectorAll('button')).find(b=>
      focused.pqAct?b.dataset.pqAct===focused.pqAct:b.dataset.pqSeat===focused.pqSeat);
    (next&&!next.disabled?next:get('choices').querySelector('button:enabled')||get('enter').querySelector('button:enabled'))
      ?.focus({preventScroll:true});
  }
}
function update(){
  clearTimeout(timer);
  timer=setTimeout(()=>submit(seat<0?{op:'watch'}:{op:'stay',...current()},true),document.hidden?5500:1600);
}
async function submit(fields,poll=false){
  if(pending||failed)return;
  clearTimeout(timer);
  if(!poll){
    background?.abort();pending=true;
    get('state').setAttribute('aria-busy','true');
  }
  const controller=new AbortController();
  if(poll)background=controller;
  const timeout=setTimeout(()=>controller.abort(),9000);
  try{
    const response=await fetch(url,{method:'POST',body:new URLSearchParams(fields),signal:controller.signal});
    if(!response.ok&&response.status!==409)throw new Error();
    const next=await response.json();
    if(controller.signal.aborted||!Array.isArray(next.occupied))return;
    const before=seat;
    if(response.status===409&&!next.retained||fields.op==='release'){seat=-1;token='';}
    else if(next.token){seat=fields.seat;token=next.token;}
    const changed=next.step!==room.step||before!==seat;
    const occupancy=String(room.occupied)!==String(next.occupied);
    room=next;
    if(changed)render();
    else if(occupancy){
      team(room);
      if(seat<0)seats();
    }
    if(next.notice)set('status',next.notice);
    else if(changed||!poll)set('status',seat<0?'Watching live':'Saved · '+label(seat)+' connected');
  }catch{
    if(poll&&pending)return;
    failed=fields;
    get('retry').hidden=false;
    set('status','Connection lost. Reconnect to check the last move or sign in again.');
  }finally{
    clearTimeout(timeout);
    if(!poll){pending=false;get('state').removeAttribute('aria-busy');}
    if(!failed&&!pending)update();
  }
}
get('retry').onclick=()=>{
  if(!failed)return;
  const retry=failed;failed=null;get('retry').hidden=true;
  submit(retry);
};
window.addEventListener('pagehide',()=>{
  clearTimeout(timer);
  if(seat>=0)navigator.sendBeacon(url,new URLSearchParams({op:'release',...current()}));
});
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
render();update();
