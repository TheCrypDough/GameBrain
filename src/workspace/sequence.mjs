import {StudioError} from '../studio-fields.mjs';
import {findSpecialist,specialistConsultant} from '../specialist-roster.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {fieldList,readContribution} from './contribution.mjs';
import {expectedShape} from './deliverable.mjs';

const invalid=()=>new StudioError('Choose up to three fields per person from earlier contributors in this workflow.');
export function seats(plan){
  return plan.jobs.map(([id,job],index)=>{
    const shape=plan.locks?.find(f=>f.role===id)?.shape??plan.sequence?.[index]?.shape??expectedShape(plan.key,id,job);
    return {id,name:findSpecialist(id).name,shape,fields:fieldList(shape)};
  });
}

// Each reference points strictly backward. No later edit, model, role name
// or other mission can substitute its own source for the approved task.
export function sequencePlan(plan,passes){
  if(!plan.lead||plan.jobs.length<2||!Array.isArray(passes)||passes.length>3*(plan.jobs.length-1))throw invalid();
  const order=seats(plan);
  const sequence=order.map(({id,shape})=>({id,shape,read:[]}));
  for(const edge of passes){
    if(!Array.isArray(edge)||edge.length!==3)throw invalid();
    const [from,key,to]=edge;
    const i=order.findIndex(t=>t.id===from),j=order.findIndex(t=>t.id===to);
    if(i<0||i>=j)throw invalid();
    const field=order[i].fields.find(f=>f[0]===key);
    const {read}=sequence[j];
    if(!field||read.length>=3||read.some(f=>f.from===from&&f.key===key))throw invalid();
    read.push({from,key,label:field[1]});
    const size=read.reduce((n,f)=>n+order.find(o=>o.id===f.from).fields.find(t=>t[0]===f.key)[2],0);
    if(size>specialistMessageLimit)throw new StudioError('Choose shorter fields for '+order[j].name+'.');
  }
  return {...plan,sequence};
}

export function connectionFields(sequence){
  return sequence.flatMap(({id,read})=>read.map(({from,key})=>[from,key,id]));
}

// A three-step run makes a new workflow version when upstream work arrives.
// Old assignments may now refer to different forms. Never silently reinterpret
// their saved fields, even when the same labels still exist.
export function canReconnect(plan){
  if(!plan.sequence)return true;
  const {sequence,locks,...rest}=plan;
  try{
    const checked=sequencePlan(rest,connectionFields(sequence));
    return JSON.stringify(checked.sequence)===JSON.stringify(sequence);
  }catch{return false;}
}

export function incoming(seat){
  return seat.read.map(r=>findSpecialist(r.from).name+' · '+r.label).join(', ')||'No earlier draft fields';
}

export function deliveries(sequence,index,taskIds){
  const {id,read}=sequence[index];
  const send=sequence.flatMap(row=>row.read.filter(field=>field.from===id).map(field=>({
    label:field.label,receiver:findSpecialist(row.id).name
  })));
  const take=read.map(field=>{
    const i=sequence.findIndex(t=>t.id===field.from);
    if(i<0||i>=index||!taskIds[i+1])throw invalid();
    return {...field,shape:sequence[i].shape,position:i+2,task:taskIds[i+1]};
  });
  return {send,take};
}

// Recreate an incoming excerpt from the exact earlier contribution. The
// provider input is evidence of delivery only. Never display arbitrary text
// from it or substitute another run of the same assignment.
export function inputProof(source,field,receipt){
  const draft=source?.contribution;
  if(!draft||source.role!==field.from||receipt?.author!==source.specialist||
    receipt.label!==field.label||!Object.hasOwn(draft.fields,field.key))return null;
  const value=draft.fields[field.key],fixed=!!draft.held?.includes(field.key);
  if(receipt.proposal!==value||receipt.fixed!==undefined&&(!fixed||receipt.fixed!==true))return null;
  return {author:source.specialist,task:source.id,label:field.label,value,fixed,
    ...(fixed&&{marked:receipt.fixed===true})};
}

// Called only on a confirmed order. The lead is task zero. A completed
// delivery must match this version's complete read list in the same order.
export function inputsFor(sequence,tasks,index,stored){
  const seat=sequence[index-1],target=tasks[index];
  if(!seat?.read.length||target?.role!==seat.id||!target.contribution||!stored)return;
  let got;
  try{got=JSON.parse(stored);}catch{return;}
  if(!Array.isArray(got)||got.length!==seat.read.length)return;
  const items=[];
  for(const [n,field] of seat.read.entries()){
    const prior=sequence.findIndex(row=>row.id===field.from);
    if(prior<0||prior+1>=index)return;
    const source=tasks[prior+1];
    if(source?.contribution?.shape!==sequence[prior].shape)return;
    const item=inputProof(source,field,got[n]);
    if(!item)return;
    items.push(item);
  }
  return items;
}

export function receivedFields(db,claim,selected){
  const task=db.prepare(`SELECT t.specialist,t.input->>'$.specialistWork.roleId' AS role,
    t.input->'$.canvasQuestion.contribution.fixed' AS fixed,
      t.input->>'$.canvasQuestion.contribution.shape' AS shape,r.state,r.answer,j.result
    FROM mission_task t JOIN mission_run r ON r.task_id=t.id
    JOIN local_job j ON j.task_id=t.id AND j.id=r.delivery_id AND j.provider='ollama'
      AND j.status='completed' AND j.answer=r.answer
    WHERE t.mission_id=? AND t.id=? AND t.position=? AND t.agent_id=?`);
  return selected.map(src=>{
    if(src.position>=claim.position)throw invalid();
    const row=task.get(claim.mission_id,src.task,src.position,specialistConsultant.id);
    const draft=readContribution(row);
    if(!draft||row.role!==src.from||draft.shape!==src.shape||!Object.hasOwn(draft.fields,src.key))throw invalid();
    return {author:row.specialist,label:src.label,proposal:draft.fields[src.key],
      ...(draft.held?.includes(src.key)&&{fixed:true})};
  });
}
