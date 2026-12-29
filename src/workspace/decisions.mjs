import {StudioError} from '../studio-fields.mjs';
import {workflows} from './workflows.mjs';
import {seats} from './sequence.mjs';

export const lockLimit=8;
const fail=()=>{throw new StudioError('Choose distinct, editable fields. Keep each decision on one line within its limit.');};
export function decisionFields(plan){
  return seats(plan).map(seat=>({...seat,fields:seat.fields.filter(([k])=>
    !['check','handoff','reason'].includes(k)&&!((seat.shape==='animation'||plan.pace&&seat.shape==='miniatureMotion')&&k==='timing'))}));
}
// Only labels and limits are needed in the browser. Keep the authoritative
// field format, role permissions and validation here on the host.
export function choiceFields(plan){
  return decisionFields(plan).flatMap(({id:role,name,fields},i)=>
    fields.map(([key,label,limit,,options])=>({role,key,name,label,limit,options,job:plan.jobs[i][1]})));
}
export const triples=locks=>locks.map(({role,key,value})=>[role,key,value]);
export function canCarry(plan){
  if(!plan.locks)return true;
  const {locks,...rest}=plan;
  try{
    const restored=protectFields(rest,triples(locks));
    return JSON.stringify(restored.locks)===JSON.stringify(locks);
  }catch{return false;}
}

export function canRepeat(plan){
  if(!plan?.locks?.length||plan.teach||plan.need||!canCarry(plan))return false;
  if(plan.key==='solo')return true;
  const stock=new Map(workflows.get(plan.key)?.jobs);
  return plan.locks.every(f=>plan.jobs.some(([id,ask])=>id===f.role&&stock.get(id)===ask));
}

export function protectFields(source,values){
  if(!Array.isArray(values)||values.length>lockLimit)fail();
  const plan={...source},choices=decisionFields(plan);
  delete plan.locks;
  const locks=[];
  for(const item of values){
    if(!Array.isArray(item)||item.length!==3)fail();
    const [role,key,value]=item;
    const seat=choices.find(x=>x.id===role);
    const field=seat?.fields.find(row=>row[0]===key);
    if(!field||typeof value!=='string'||!value||!value.isWellFormed()||value.length>field[2]||
      value.trim().replace(/\s+/gu,' ')!==value||/[\p{Cc}]/u.test(value)||/^(?:```|\{\s*")/u.test(value))fail();
    const allowed=field[4];
    if(allowed&&!allowed.includes(value))throw new StudioError(field[1]+' · Choose '+allowed.join(', ')+'.');
    if(locks.some(f=>f.role===role&&(f.key===key||(!allowed&&!seat.fields.find(row=>row[0]===f.key)?.[4]&&f.value.toLowerCase()===value.toLowerCase()))))fail();
    locks.push({role,shape:seat.shape,key,label:field[1],author:seat.name,value});
  }
  if(locks.length)plan.locks=locks;
  return plan;
}

export const instruction=f=>'Keep · '+f.author+' · '+f.label+' · '+f.value;
export function lockedValues(locks){
  if(!locks)return;
  return Object.fromEntries([...Map.groupBy(locks,f=>f.role)].map(([role,rows])=>
    [role,Object.fromEntries(rows.map(f=>[f.key,f.value]))]));
}
