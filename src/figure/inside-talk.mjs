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
export function meetPartner(talk,slot,figure,x,avatar,controls){
  const actor={slot,figure,x,z:0,avatar,controls,yaw:0,motion:'still',phase:0,time:0};
  const react=motion=>{
    actor.motion=motion;
    actor.phase=0;
    actor.seconds=controls?.[motion].seconds??timing({...figure,motion}).seconds;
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

// Compare the actual words in the draft. This is a reading cue, never an
// automatic fix. Two characters may intentionally share a parent or home.
export function viewpointNotes(play){
  const talk=play?.talk;
  if(!talk)return [];
  const claims=new Map();
  const words=/(?:^|[^\p{L}\p{N}_])(my|your)\s+(\p{L}[\p{L}’'-]{1,29})(?=$|[^\p{L}\p{N}_])/giu;
  function phrases(text,visit){
    for(const [,pronoun,word] of (text??'').matchAll(words)){
      if(/^(?:own|little|old|big|best|last|first|only|other|dear|next|new|real|favorite|true)$/iu.test(word))continue;
      visit(word.toLowerCase().replace(/['’]s$/u,''),pronoun.toLowerCase(),pronoun+' '+word);
    }
  }
  for(const line of [talk.greeting,talk.fallback,talk.return]){
    phrases(line,(word,who,phrase)=>{
      if(who==='my'&&!claims.has(word))claims.set(word,phrase);
    });
  }
  const result=new Map();
  const inspect=(text,target,side,pointOfView,field)=>{
    phrases(text,(word,who,phrase)=>{
      if(who!==pointOfView||!claims.has(word))return;
      if(!result.has(word))result.set(word,{word,claim:claims.get(word),checks:[]});
      const checks=result.get(word).checks;
      if(!checks.some(check=>check.target===target))checks.push({side,target,field,phrase});
    });
  };
  inspect(talk.choice,'player’s promise',null,'my','choice');
  inspect(talk.fallback,'refusal',null,'your','fallback');
  inspect(talk.return,'return visit',null,'your','return');
  inspect(play.question,'question',null,'your','question');
  for(const side of ['left','right'])inspect(play[side].reply,side+' ending',side,'your');
  return [...result.values()].sort((a,b)=>b.checks.length-a.checks.length).map(({word,claim,checks})=>{
    const quotes=[...new Set(checks.map(({phrase})=>'“'+phrase+'”'))];
    return {word,checks,text:(talk.name||'The character')+' says “'+claim+'”. Check '+quotes.join(' and ')+
      (checks.length===1?' in the '+checks[0].target+'.':' in '+checks.length+' places.')};
  });
}

// Show a single cue for each possible shift. A word may change across
// several actions, or two different things may change in the same line.
export function showViewpoint(box,notes,go){
  const block=document.createElement('div');
  let rest;
  for(const [index,note] of notes.entries()){
    if(index===1){
      rest=document.createElement('details');
      const label=document.createElement('summary');
      label.textContent=notes.length-1+' more wording '+(notes.length===2?'check':'checks');
      rest.append(label);
      block.append(rest);
    }
    const group=document.createElement('div');
    const line=document.createElement('p');
    line.textContent=note.text;
    group.append(line);
    if(go){
      const links=document.createElement('div');
      links.className='ip-word-links';
      for(const check of note.checks){
        const button=document.createElement('button');
        button.type='button';
        button.textContent=check.target[0].toUpperCase()+check.target.slice(1);
        button.setAttribute('aria-label','Review '+check.target+' for '+check.phrase);
        button.onclick=()=>go(check);
        links.append(button);
      }
      group.append(links);
    }
    (rest??block).append(group);
  }
  if(notes.length)box.append(block);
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
