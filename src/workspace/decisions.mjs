import {StudioError} from '../studio-fields.mjs';
import {choicesFor} from '../systems/recipes.mjs';
import {seats} from './sequence.mjs';

export const lockLimit=8;
const fail=()=>{throw new StudioError('Choose distinct, editable fields. Keep each decision on one line within its limit.');};
export function decisionFields(plan){
  return seats(plan).map(seat=>({...seat,fields:seat.fields.filter(([k])=>
    !['check','handoff','reason'].includes(k)&&!(seat.shape==='animation'&&k==='timing'))}));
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
    const allowed=choicesFor(seat.shape,key);
    if(allowed&&!allowed.includes(value))throw new StudioError(field[1]+' · Choose '+allowed.join(', ')+'.');
    if(locks.some(f=>f.role===role&&(f.key===key||(!allowed&&!choicesFor(seat.shape,f.key)&&f.value.toLowerCase()===value.toLowerCase()))))fail();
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
