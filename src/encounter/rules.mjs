// An engine-neutral, 60 tick encounter. All frame ranges are half open.
// Each input acts on the displayed frame, before that frame resolves.
import {signals} from '../figure/signals.mjs';

export const tickRate=60;
export const options={
  creature:['Creature',['Lantern moth','Crown beetle','Sky ray']],
  glow:['Signal color',['Gold','Ice','Orchid']],
  warning:['Warning',[36,48,60,72,96]],
  impact:['Active',[6,10,14,18]],
  guard:['Guard window',[10,16,22,30]],
  recovery:['Recovery',[30,42,54,72,90]],
  pose:['Warning pose',['Gather','Rise','Spread']],
  pattern:['Lanes',['Follow','Alternate','Split']],
  goal:['Counters to win',[2,3,4,5]]
};
export const initial={title:'First encounter',creature:'Lantern moth',glow:'Gold',warning:72,impact:10,
  guard:22,recovery:72,pose:'Gather',pattern:'Alternate',goal:3};
export function readEncounter(raw){
  const title=raw?.title,hasSignal=raw!=null&&Object.hasOwn(raw,'signal');
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Object.hasOwn(raw,'title')||
      Object.keys(raw).length!==Object.keys(initial).length+Number(hasSignal)||
      hasSignal&&(typeof raw.signal!=='string'||!Object.hasOwn(signals,raw.signal))||
      typeof title!=='string'||!title.trim()||title.length>80||!title.isWellFormed()||/\p{Cc}/u.test(title)||
      !Object.entries(options).every(([key,[,choices]])=>Object.hasOwn(raw,key)&&choices.includes(raw[key]))){
    throw new Error('Choose a name, creature, movement and timing from the encounter controls.');
  }
  // Existing games keep their original shape and mix until the owner adds a signal.
  const game=Object.fromEntries(Object.keys(initial).map(key=>[key,key==='title'?title.trim():raw[key]]));
  if(hasSignal)game.signal=raw.signal;
  return game;
}
export const labels={ready:'Ready',warning:'Warning',impact:'Contact',recovery:'Counter',win:'Cleared',loss:'Try again'};
export const ended=state=>['win','loss'].includes(state.phase);
export const moves=['left','right','guard','counter'];
export function fresh(){
  return {phase:'ready',frame:0,total:0,turn:0,x:1,from:1,travel:0,target:[],health:3,points:0,
    shield:-1,hit:false,countered:false,events:[],result:'',message:'Read the warning, then move out or guard.'};
}
function note(state,message){
  if(state.message===message)return;
  state.message=message;
  state.events.unshift({message,turn:state.turn,time:state.total,phase:state.phase,frame:state.frame});
  if(state.events.length>12)state.events.pop();
}
const enter=(s,phase)=>{s.phase=phase;s.frame=0;};
export function span(s,c){
  return s.phase==='warning'&&s.turn===1?c.warning+30:c[s.phase]??0;
}
export function begin(s,c){
  if(!['ready','recovery'].includes(s.phase))return;
  enter(s,'warning');
  s.turn++;s.hit=false;s.countered=false;s.shield=-1;s.result='';
  const double=s.turn>1&&(c.pattern==='Split'||(c.pattern==='Alternate'&&s.turn%2===0));
  s.target=[s.x];
  if(double)s.target.push(s.x===1?(s.turn%3===0?0:2):2-s.x);
  note(s,(double?'Two lanes':'One lane')+' marked. Move to a clear lane or guard near contact.');
}
export const lanes=['Left','Middle','Right'];
export const stepFrames=9;
export function position(s){
  return s.travel?s.x+(s.from-s.x)*s.travel/stepFrames:s.x;
}
export function input(s,c,key){
  if(s.phase==='ready'||ended(s)||!moves.includes(key))return false;
  if(key==='left'||key==='right'){
    if(s.travel)return false;
    const destination=s.x+(key==='left'?-1:1);
    if(destination<0||destination>2)return false;
    s.from=s.x;s.x=destination;s.travel=stepFrames;
    return true;
  }
  if(key==='guard'){
    if(s.phase!=='warning'){note(s,'Guard before contact.');return false;}
    if(s.shield>=0){note(s,'One guard per warning. A clear lane still works.');return false;}
    s.shield=s.frame;
    note(s,span(s,c)-s.frame<=c.guard?'Guard timed. Keep your stance.':'Early guard. Move to a clear lane.');
    return true;
  }
  if(s.phase!=='recovery'||s.hit||s.countered){
    if(!s.hit&&!s.countered)note(s,'Wait for the counter window after contact.');
    return false;
  }
  s.points++;s.countered=true;
  note(s,'Counter landed. '+s.points+' of '+c.goal+'.');
  if(s.points===c.goal)enter(s,'win');
  return true;
}

export function advance(s,c){
  if(s.phase==='ready'||ended(s))return;
  s.total++;
  if(s.travel)s.travel--;
  if(s.phase==='impact'&&s.target.includes(Math.round(position(s)))&&s.result!=='Guarded'&&!s.hit){
    s.hit=true;s.health--;s.result='Hit';
    note(s,'Hit in the '+lanes[Math.round(position(s))].toLowerCase()+' lane. Leave it before the next contact.');
    if(!s.health){enter(s,'loss');return;}
  }
  s.frame++;
  if(s.frame<span(s,c))return;
  if(s.phase==='warning'){
    const blocked=s.shield>=0&&s.frame-s.shield<=c.guard;
    s.result=blocked?'Guarded':'';
    enter(s,'impact');
    if(blocked)note(s,'Guarded. Get ready to counter.');
  }else if(s.phase==='impact'){
    if(!s.hit&&!s.result)s.result='Dodged';
    enter(s,'recovery');
    note(s,s.hit?'Recover. Try moving during the next warning.':s.result+'. Counter now.');
  }else{
    if(!s.hit&&!s.countered)note(s,'Missed the counter. Try earlier in the next recovery.');
    begin(s,c);
  }
}
