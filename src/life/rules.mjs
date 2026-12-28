import {pack,unpack} from './track.mjs';

export const choices=['Auto','Grow','Make','Cook','Rest','Meet','Talk'];
export const tips={
  Auto:'Follow the resident’s routine.',
  Grow:'Collect two supplies in the garden.',
  Make:'Spend one supply at the workbench to finish a creation.',
  Cook:'Recover four food points in the kitchen.',
  Rest:'Recover four energy and take a break.',
  Meet:'Meet at the table. If both arrive, trust rises by two.',
  Talk:'Leave a message to ease tension. It cannot replace a meeting.'
};
export const rooms={Grow:'Garden',Make:'Workshop',Cook:'Kitchen',Rest:'Bed',Meet:'Table',Talk:'Desk'};
export const start=8,finish=20,turns=finish-start;
export const stamp=h=>(h<10?'0':'')+h+':00';
const bounded=v=>Math.max(0,Math.min(6,v));
const name=(d,i)=>i?d.nameB:d.nameA;
const resident=(job,mood)=>({job,mood,food:5,energy:5,where:'Rest',blocked:'',react:false});
export function begin(d){
  return {hour:start,trust:2,stock:d.supply,made:0,last:1,meet:d.hour,met:0,missed:0,
    people:[resident(d.first,d.moodA),resident(d.second,d.moodB)],events:[],status:'playing'};
}
function decide(s,p){
  if(s.hour===s.meet)return ['Meet','Appointment'];
  if(p.food<=1&&p.food<=p.energy)return ['Cook','Hungry'];
  if(p.energy<=1)return ['Rest','Tired'];
  if(p.react){
    if(p.mood==='Talking')return ['Talk','Wants to reconnect'];
    if(p.mood==='Taking space')return ['Rest','Needs time alone'];
    return ['Grow','Offers to help'];
  }
  if(p.blocked&&!(p.blocked==='Make'&&!s.stock))return [p.blocked,'Waiting for a room'];
  if(p.job==='Host'&&s.hour%3===0&&s.trust<5)return ['Talk','Checks in'];
  if(!s.stock||p.job==='Grower'&&s.stock<3)return ['Grow','Stock the shelves'];
  return ['Make','Finish the order'];
}
function winner(s,priority,request){
  if(priority==='Most tired'&&s.people[0].energy!==s.people[1].energy)
    return s.people[0].energy<s.people[1].energy?0:1;
  if(priority==='Earlier request'){
    const first=s.people.map(p=>p.blocked===request);
    if(first[0]!==first[1])return first[0]?0:1;
    return 0;
  }
  return 1-s.last;
}
export function plan(d,s,inputs){
  const choices=s.people.map((p,i)=>{
    const [want,why]=inputs[i]==='Auto'?decide(s,p):[inputs[i],'Your direction'];
    return {want,why,act:want,delay:''};
  });
  const closed=d.outage.endsWith(' at '+s.hour)?d.outage.split(' ')[0]:null;
  const hours=choices.map(row=>{
    if(rooms[row.want]===closed)row.delay=closed+' closed';
    else if(row.want==='Make'&&!s.stock)row.delay='No supplies';
    return row;
  });
  const request=hours[0].want;
  let assigned=null;
  if(!hours[0].delay&&hours[1].want===request&&!['Meet','Rest'].includes(request)){
    assigned=winner(s,d.priority,request);
    hours[1-assigned].delay=rooms[request]+' reserved for '+name(d,assigned);
  }
  const taken=new Set(hours.filter(row=>!row.delay).map(row=>row.act));
  for(const row of hours){
    if(!row.delay)continue;
    row.act=['Grow','Cook','Rest'].find(action=>action==='Rest'||rooms[action]!==closed&&!taken.has(action));
    taken.add(row.act);
  }
  return {hours,assigned};
}

// Both people propose their next action against the same clock and inventory.
// Resolve reservations first, then commit one hour as a single decision.
export function step(d,s,inputs){
  if(s.status!=='playing')return;
  if(!Array.isArray(inputs)||inputs.length!==2||!choices.includes(inputs[0])||!choices.includes(inputs[1]))
    throw new Error('Choose one activity for each person.');
  const {hours,assigned}=plan(d,s,inputs);
  if(assigned!==null)s.last=assigned;
  const together=hours.every(row=>row.act==='Meet');
  const missed=!together&&s.meet===s.hour;
  const lines=[];
  for(const [i,row] of hours.entries()){
    const p=s.people[i],action=row.act;
    p.where=action;p.blocked=row.delay?row.want:'';
    p.react=missed;
    p.energy=bounded(p.energy+(action==='Rest'?4:action==='Grow'||action==='Make'?-1:0));
    p.food=bounded(p.food+(action==='Cook'?4:s.hour%2===0?-1:0));
    if(action==='Make'){s.stock--;s.made++;}
    if(action==='Grow')s.stock+=2;
    if(action==='Talk')s.trust=bounded(s.trust+1);
    if(row.delay)lines.push(row.delay+'. '+name(d,i)+' switched to '+action+'.');
  }
  if(together){
    s.trust=bounded(s.trust+2);s.met++;s.meet=null;
    lines.push('Met at the table. Trust increased.');
  }else if(missed){
    s.trust=bounded(s.trust-1);s.missed++;
    s.meet=s.hour+d.retry<finish?s.hour+d.retry:null;
    lines.push('Missed the meeting. '+(s.meet?'Try again at '+stamp(s.meet)+'.':'Choose Meet together before closing.'));
  }else if(hours.some(row=>row.act==='Meet'))lines.push('Only one person reached the table.');
  if(s.people.some(p=>!p.food||!p.energy)){
    s.trust=bounded(s.trust-1);
    lines.push('An unmet need cost one trust point.');
  }
  s.events.push({hour:s.hour,hours,lines});
  s.hour++;
  if(s.hour===finish){
    s.status=s.made>=d.goal&&s.met>0&&s.trust>=3&&s.people.every(p=>p.energy&&p.food)?'complete':'review';
  }
}
export function replay(d,log){
  if(!Array.isArray(log)||log.length>turns)throw new Error('This save has an invalid clock.');
  const s=begin(d);
  for(const move of log)step(d,s,move);
  return s;
}
export function checkpoint(d,log){
  replay(d,log);
  return {format:'gamebrain.day',version:1,household:pack(d),moves:log.map(m=>m.slice())};
}
export function restore(d,raw){
  if(!raw||raw.format!=='gamebrain.day'||raw.version!==1||Object.keys(raw).length!==4)
    throw new Error('Choose a household play save.');
  const saved=unpack(raw.household);
  if(JSON.stringify(pack(saved))!==JSON.stringify(pack(d)))throw new Error('This save belongs to a different household or rule set.');
  replay(d,raw.moves);
  return raw.moves.map(m=>m.slice());
}
export function goals(d,s){
  return [[s.made>=d.goal,'Make '+d.goal+' items'],[s.met>0,'Meet in person'],[s.trust>=3,'Trust at least 3'],
    [s.people.every(p=>p.energy&&p.food),'Both fed and rested']];
}
