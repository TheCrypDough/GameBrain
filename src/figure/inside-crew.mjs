import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {readPlay,reactions} from './inside-rules.mjs';
import {insideShapes,insideForms,insideLinks} from './inside-roles.mjs';

function ensure(test,why='Reopen this scene from its crew discussion.',status=409){
  if(!test)throw new StudioError(why,status);
}
const flat=v=>typeof v==='string'&&v.trim().replace(/\s+/gu,' ');
export function cameraOrder(record,settings){
  const shots=record.plan.shots.map(({view,size},i)=>`${i+1} ${view.toUpperCase()} ${size}`);
  return `Control ${settings.slot.toUpperCase()} after frame ${settings.at}. Shots: ${shots.join(', ')}.`;
}

export async function inviteInside(tools,p,record){
  const {formData,request,store,check,reply,response}=tools;
  const {data}=await formData(request,32768,['data']);
  let body,settings;
  try{
    body=JSON.parse(data);
    settings=readPlay(body.settings,record.plan,record.cast.length===2);
  }catch{throw new StudioError('Review the choices before asking the crew.');}
  const note=flat(body.note);
  ensure(note&&note.length<=190&&note.isWellFormed()&&!/\p{Cc}/u.test(note),
    'Describe the decision in 190 characters or fewer.',400);
  const brief=note+'\n'+cameraOrder(record,settings);
  const speaker=body.speaker===undefined?undefined:store.workflowOutputs.speaker(p,body.speaker,settings.talk??null).id;
  const seat={scene:record.id,take:record.take,settings,...(speaker&&{speaker})};
  check();
  const entry=store.workflows.planStage(p,body.request,brief,seat,insideLinks);
  return reply(response,{id:entry.id},201);
}

const gesture=Object.fromEntries(Object.entries(reactions).map(([k,v])=>[v,k]));
const fields={insideTitle:'name',insideQuestion:'question',insideActions:'label',insideReactions:'gesture',insideOutcomes:'reply',insideShots:'cut'};
function suggestions(plan,task){
  const {contribution,role}=task;
  const shape=contribution?.shape;
  if(!shape||shape!==insideShapes[role])return [];
  const prop=fields[shape];
  const out=[];
  for(const [key,title] of insideForms[shape]){
    if(key!==prop&&key!=='left'&&key!=='right')continue;
    const word=contribution.fields[key];
    const slot=prop===key?null:key;
    const value=prop==='gesture'?gesture[word]:prop==='cut'?word==='End here'?-1:Number(word.slice(5))-1:word;
    const issue=prop==='cut'&&value>=plan.shots.length?'Shot unavailable in this scene.':'';
    out.push({key,title,slot,prop,value,word,issue,task:task.id,role,name:findSpecialist(role).name,
      held:!!contribution.held?.includes(key)});
  }
  return out;
}

export function sceneCrew(store,p,record,id){
  ensure(typeof id==='string'&&id.length>0);
  const {entry,threads}=store.workflows.details(p,id);
  const {inside}=entry.plan;
  ensure(entry.plan.key==='takeover'&&inside?.scene===record.id&&inside.take===record.take);
  const settings=readPlay(inside.settings,record.plan,record.cast.length===2);
  const groups=threads.map(({mission,tasks})=>({
    mission,items:tasks.flatMap(task=>suggestions(record.plan,task))
  })).filter(group=>group.items.length);
  return {id,version:entry.version,settings,speaker:inside.speaker,groups};
}

// Reconstruct just the credited controls from an immutable build. That
// works even after the original discussion leaves the recent replies list.
export function buildTeam(saved){
  if(!saved?.crew)return;
  const {id,version,mission}=saved.crew;
  const {settings}=saved;
  const items=saved.crew.items.map(item=>{
    const prop=fields[insideShapes[item.role]];
    const slot=prop===item.key?null:item.key;
    const side=slot?settings[slot]:settings;
    const value=prop==='cut'?side.first:side[prop];
    const word=prop==='cut'?value===-1?'End here':'Shot '+(value+1):prop==='gesture'?reactions[value]:value;
    return {...item,prop,slot,value,word,name:findSpecialist(item.role).name};
  });
  return {id,version,basis:saved.id,settings,groups:[{mission,items}]};
}

export function matches(settings,item){
  const {slot,prop,value}=item;
  if(!slot)return settings[prop]===value;
  const side=settings[slot];
  if(prop==='cut')return side.first===value&&side.last===value;
  return side[prop]===value;
}

// Accept only the visible fields from one verified mission. Re-resolve
// credits here so a posted value cannot impersonate another specialist.
export function castCredits(store,p,record,settings,receipt,source){
  if(receipt===undefined)return;
  ensure(receipt&&Array.isArray(receipt.items)&&receipt.items.length>0&&receipt.items.length<=10);
  const team=receipt.basis===undefined?sceneCrew(store,p,record,receipt.id):buildTeam(source);
  ensure(team&&team.id===receipt.id&&team.basis===receipt.basis);
  const {id,version,groups,basis}=team;
  const group=groups.find(row=>row.mission===receipt.mission);
  ensure(group);
  const seen=new Set();
  const items=receipt.items.map(input=>{
    const item=group.items.find(row=>row.task===input?.task&&row.key===input?.key);
    ensure(item&&!item.issue&&matches(settings,item)&&
      !(item.prop==='gesture'&&record.plan[settings.slot].avatar),'Only credit a matching proposal from this crew.');
    const control=[item.slot,item.prop].join('.');
    ensure(!seen.has(control));seen.add(control);
    const {task,key,title,role,held}=item;
    return {task,key,title,role,held};
  });
  return {id,version,mission:group.mission,items,...(basis&&{basis})};
}
