import {trace,brief} from './party-review.mjs';
import {markPlayers} from './party-markers.mjs';
import {places} from './track.mjs';
import {atlas} from './atlas.mjs';

const root=document.querySelector('[data-round]');
const {data,rules,moves,point}=JSON.parse(root.dataset.round);
const review=trace(data,rules,moves);
const get=name=>root.querySelector('[data-rp-'+name+']');
const draw=atlas(get('map')),range=get('range'),draft=root.querySelector('textarea');
const notes=new Map();
let step=0,timer;
const jumps={Trade:'Trades',Rewards:'Rewards',Ballot:'Votes'};
for(const kind of Object.keys(jumps)){
  const ids=review.progress[kind],button=document.createElement('button');
  button.textContent=jumps[kind]+' · '+ids.length;
  button.disabled=!ids.length;
  button.dataset.rpJump=kind;
  button.onclick=()=>seek(ids.find(i=>i>step)??ids[0]);
  button.title='Jump to the next '+kind.toLowerCase()+' move';
  get('jumps').append(button);
}
function paint(next){
  step=next;
  const m=review.moments[step-1],group=review.at(step),seat=m?.seat??0;
  const player=group.heroes[seat];
  for(const btn of get('jumps').children)btn.classList.toggle('pq-main',btn.dataset.rpJump===m?.kind);
  draw(data,player,-2);
  markPlayers(get('map'),data,group,seat);
  get('count').textContent=step+' / '+moves.length;
  get('before').disabled=step===0;
  get('next').disabled=step===moves.length;
  get('play').disabled=!moves.length;
  range.value=String(step);
  range.setAttribute('aria-valuetext','Move '+step+' of '+moves.length);
  get('action').textContent=m?'P'+(seat+1)+' · '+m.label:'Before anyone moved';
  get('result').textContent=m?.why||data[places[player.here]]+' · '+(player.hero?data[player.hero]:'Choose a class');
  get('team').replaceChildren(...group.heroes.map((v,i)=>{
    const node=document.createElement('div'),who=document.createElement('strong');
    node.className='pq-member pq-player-'+i+(seat===i?' pq-you':'');
    who.textContent='P'+(i+1)+' · '+data[places[v.here]];
    const fact=[v.stock+' '+data.supply,v.xp+' XP',v.key&&data.tool,v.friend&&data.ally,
      group.votes[i]&&'Voted · '+data[group.votes[i]],v.paid&&'Paid',v.finished&&'Across'];
    node.append(who,fact.filter(Boolean).join(' · '));
    return node;
  }));
  get('pin').href=location.pathname+'?through='+moves.length+'&move='+step;
  draft.value=notes.get(step)??brief(review,rules,step);
}
function pause(){
  clearInterval(timer);timer=null;
  get('play').textContent='Play';
}
function seek(index){pause();paint(index);}
get('play').onclick=()=>{
  if(timer){pause();return;}
  if(step===moves.length)paint(0);
  get('play').textContent='Pause';
  timer=setInterval(()=>{
    paint(step+1);
    if(step===moves.length)pause();
  },920);
};
get('before').onclick=()=>seek(Math.max(0,step-1));
get('next').onclick=()=>seek(Math.min(moves.length,step+1));
range.oninput=()=>seek(Number(range.value));
draft.oninput=()=>notes.set(step,draft.value);
root.querySelector('form').addEventListener('focusin',pause);
root.querySelector('details').ontoggle=event=>{if(event.target.open)pause();};
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
paint(point??review.progress[rules.probe][0]??moves.length);
