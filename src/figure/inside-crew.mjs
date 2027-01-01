import {briefLimit} from '../workspace/suggest.mjs';
import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {verifyLines} from './inside-line-audio.mjs';
import {readPlay,reactions} from './inside-rules.mjs';
import {insideShapes,insideForms,insideLinks,encounterLocks} from './inside-roles.mjs';

function ensure(test,why='Reopen this scene from its crew discussion.',status=409){
  if(!test)throw new StudioError(why,status);
}
const flat=v=>typeof v==='string'&&v.trim().replace(/\s+/gu,' ');
export function cameraOrder(record,settings,compact=false){
  const shots=record.plan.shots.map(({view,size,track},i)=>track?(i+1)+' Blender':`${i+1} ${compact?view[0].toUpperCase():view.toUpperCase()} ${size}`);
  return `Control ${settings.slot.toUpperCase()} after frame ${settings.at+1}. Shots: ${shots.join(', ')}.`;
}

export async function inviteInside(tools,p,record){
  const {formData,request,store,check,reply,response}=tools;
  const {data}=await formData(request,98304,['data']);
  let body,settings;
  try{
    body=JSON.parse(data);
    settings=readPlay(body.settings,record.plan,record.cast.length===2);
  }catch{throw new StudioError('Review the choices before asking the crew.');}
  const note=flat(body.note);
  ensure(note&&note.length<=190&&note.isWellFormed()&&!/\p{Cc}/u.test(note),
    'Describe the decision in 190 characters or fewer.',400);
  let encounter;
  if(Object.hasOwn(body,'encounter')){
    const keys=body.encounter;
    ensure(record.cast.length===2&&Array.isArray(keys)&&keys.length<=5&&new Set(keys).size===keys.length,
      'Choose two performers and the lines you want to keep.',400);
    encounter=keys.map(key=>{
      const field=typeof key==='string'&&Object.hasOwn(encounterLocks,key)&&encounterLocks[key];
      const line=field&&settings.talk?.[key];
      ensure(line&&line.length<=field.limit&&flat(line)===line,'Check the length and spacing of each fixed line.',400);
      return [field.id,key,line];
    });
  }
  const avatar=record.plan[settings.slot].avatar;
  const playable=avatar&&store.filmStage.hasControls(p,avatar.version);
  let brief=note+'\n'+cameraOrder(record,settings)+(playable?
    '\nWave triggers the creator’s recorded gesture. Its content is private. Guard and Jump use the player rig.':'');
  // Twelve shots plus the full creator note still fit. Preserve every
  // shot number and only shorten our own labels.
  if(brief.length>briefLimit)brief=note+'\n'+cameraOrder(record,settings,true)+
    '\nS = stage.'+(playable?' Wave = captured gesture.':'');
  const speaker=body.speaker===undefined?undefined:store.workflowOutputs.speaker(p,body.speaker,settings.talk??null).id;
  const lines=verifyLines(store,p,settings,body.lines);
  const seat={scene:record.id,take:record.take,settings,...(speaker&&{speaker}),...(lines&&{lines})};
  check();
  const entry=store.workflows.planStage(p,body.request,brief,seat,insideLinks,encounter);
  return reply(response,{id:entry.id},201);
}

const gesture=Object.fromEntries(Object.entries(reactions).map(([k,v])=>[v,k]));
const fields={insideTitle:'name',insideQuestion:'question',insideActions:'label',insideReactions:'gesture',insideOutcomes:'reply',insideShots:'cut'};
const gate={'Both open':'none','Unlock left':'left','Unlock right':'right'};
function target(shape,key){
  if(shape==='insideHost'||shape==='insideExchange'||shape==='insideAccess'&&key==='gate')return {slot:'talk',prop:key};
  const prop=fields[shape];
  if(!prop||key!==prop&&key!=='left'&&key!=='right')return null;
  return {slot:prop===key?null:key,prop};
}
function suggestions(plan,task){
  const {contribution,role}=task;
  const shape=contribution?.shape;
  if(!shape||shape!==insideShapes[role])return [];

  const out=[];
  for(const [key,title] of insideForms[shape]){
    const control=target(shape,key);
    if(!control)continue;
    const {prop,slot}=control;
    const word=contribution.fields[key];

    const value=prop==='gate'?gate[word]:prop==='gesture'?gesture[word]:prop==='cut'?word==='End here'?-1:Number(word.slice(5))-1:word;
    const issue=prop==='cut'&&value>=plan.shots.length?'Shot unavailable in this scene.':'';
    out.push({key,title,slot,prop,value,word,issue,task:task.id,role,name:findSpecialist(role).name,
      ...(prop==='gate'&&{rehearse:contribution.fields.rehearse}),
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
  return {id,version:entry.version,settings,speaker:inside.speaker,lines:inside.lines,groups};
}

// Reconstruct just the credited controls from an immutable build. That
// works even after the original discussion leaves the recent replies list.
export function buildTeam(saved){
  if(!saved?.crew)return;
  const {id,version,mission}=saved.crew;
  const {settings}=saved;
  const items=saved.crew.items.map(item=>{
    const {prop,slot}=target(insideShapes[item.role],item.key);

    const side=slot?settings[slot]:settings;
    const value=prop==='cut'?side.first:side[prop];
    const word=prop==='gate'?Object.keys(gate).find(k=>gate[k]===value):prop==='cut'?value===-1?'End here':'Shot '+(value+1):prop==='gesture'?reactions[value]:value;
    return {...item,prop,slot,value,word,name:findSpecialist(item.role).name};
  });
  return {id,version,basis:saved.id,settings,groups:[{mission,items}]};
}

export function matches(settings,item){
  const {slot,prop,value}=item;
  if(!slot)return settings[prop]===value;
  const side=settings[slot];
  if(prop==='cut')return side.first===value&&side.last===value;
  return side?.[prop]===value;
}

// Accept only the visible fields from one verified mission. Re-resolve
// credits here so a posted value cannot impersonate another specialist.
export function castCredits(store,p,record,settings,receipt,source){
  if(receipt===undefined)return;
  ensure(receipt&&Array.isArray(receipt.items)&&receipt.items.length>0&&receipt.items.length<=11);
  const team=receipt.basis===undefined?sceneCrew(store,p,record,receipt.id):buildTeam(source);
  ensure(team&&team.id===receipt.id&&team.basis===receipt.basis);
  const {id,version,groups,basis}=team;
  const group=groups.find(row=>row.mission===receipt.mission);
  ensure(group);
  const seen=new Set();
  const items=receipt.items.map(input=>{
    const item=group.items.find(row=>row.task===input?.task&&row.key===input?.key);
    ensure(item&&!item.issue&&matches(settings,item)&&
      !(item.prop==='gesture'&&record.plan[settings.slot].avatar&&
        !store.filmStage.hasControls(p,record.plan[settings.slot].avatar.version)),'Only credit a matching proposal from this crew.');
    const control=[item.slot,item.prop].join('.');
    ensure(!seen.has(control));seen.add(control);
    const {task,key,title,role,held}=item;
    return {task,key,title,role,held};
  });
  return {id,version,mission:group.mission,items,...(basis&&{basis})};
}
