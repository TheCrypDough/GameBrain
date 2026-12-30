import {conversation,dialogueFor} from './conversation.mjs';
import {timing} from './recipe.mjs';

export const spokenFields={name:80,greeting:420,choice:300,fallback:420,return:420};
const labels={name:'the character’s name',greeting:'their first line',choice:'the player’s promise',
  fallback:'the refusal',return:'their line on return'};

export function readTalk(data,pair,exact,text){
  if(!pair)throw Error('Cast both performers before adding a conversation.');
  exact(data,[...Object.keys(spokenFields),'gate']);
  const talk={};
  for(const [key,limit] of Object.entries(spokenFields))talk[key]=text(data[key],labels[key],limit);
  if(!['none','left','right'].includes(data.gate))throw Error('Choose which path a return visit opens.');
  return {...talk,gate:data.gate};
}

// Run the same dialogue as an outdoor visit. Allow only the actions shown
// to this player. A promise alone cannot open the selected ending.
export function meetPartner(talk,slot,figure,x,avatar){
  const actor={slot,figure,x,z:0,avatar,yaw:0,motion:'still',phase:0,time:0};
  const react=motion=>{
    actor.motion=motion;
    actor.phase=0;
    actor.seconds=timing({...figure,motion}).seconds;
  };
  react('still');
  const visit=conversation({graph:dialogueFor(talk),after:'still'},react);
  function begin(){
    if(!visit.seen)visit.enter();
    else if(visit.gone())visit.enter(visit.remembered()?'talk-kept':'talk');
  }
  function say(action){
    if(!visit.conversing)return;
    if(action==='leave'){visit.exit();return;}
    if(!['choose','ask','undo'].includes(action))return;
    const next=visit.row.options.find(a=>a.id===action);
    if(!next)return;
    visit.enter(next.to);
    if(action!=='ask')react(action==='choose'?'greet':'still');
  }
  function tick(walk,dt){
    actor.time+=dt;
    actor.phase+=dt/actor.seconds;
    if(actor.phase>=1)react('still');
    const aim=Math.atan2(walk.x-x,walk.z);
    const turn=aim-actor.yaw;
    actor.yaw+=Math.min(1,dt*7)*Math.atan2(Math.sin(turn),Math.cos(turn));
  }
  return {actor,visit,talk,begin,say,tick,locked:side=>talk.gate===side&&!visit.returned};
}

// Bring the walker downstage before crossing. If a player has walked
// behind the partner, step around the collision circle first.
export function steerTo(walk,gx,gz){
  const p=walk.partner;
  if(p!==null&&walk.z<0&&Math.abs(walk.x-p)<.83){
    const side=Math.sign(walk.x-p)||-Math.sign(p);
    return [p+side*.92-walk.x,0];
  }
  return [walk.z<.96?0:gx-walk.x,gz-walk.z];
}
