import {StudioError} from '../studio-fields.mjs';
import {fieldList} from './contribution.mjs';
import {draftStamp} from './critique-store.mjs';

// Persist the exact excerpt beside its attribution. The model sees the
// proposal and author, never this Studio reference or the rest of the task.
export const sourceKey=part=>(part.sheet?.id??part.task)+'.'+part.field+'.'+part.stamp;
export const passage=part=>part.sheet?
  (part.direction?'Creator direction':'Sheet reference')+' · '+part.author+' · '+part.label+' · '+part.value:
  (part.fixed?'Creator wording via ':'Proposal from ')+part.author+' · '+part.label+' · '+part.value;

export function sourceParts({entry,threads}){
  const parts=[...(entry.plan.inputs??[])];
  for(const thread of threads)for(const task of thread.tasks){
    if(!task.contribution)continue;
    const stamp=draftStamp(task);
    const {shape,fields}=task.contribution;
    for(const [field,label] of fieldList(shape))if(typeof fields[field]==='string'&&fields[field].trim()){
      parts.push({task:task.id,mission:thread.mission,author:task.specialist,stamp,field,label,value:fields[field],
        ...(task.contribution.held?.includes(field)&&{fixed:true})});
    }
  }
  return parts;
}

export function selectedParts(choices,refs){
  if(!Array.isArray(refs)||refs.length<1||refs.length>6||new Set(refs).size!==refs.length)
    throw new StudioError('Choose between one and six different fields.');
  const pool=new Map(choices.map(row=>[sourceKey(row),row]));
  return refs.map(ref=>{
    if(!pool.has(ref))throw new StudioError('A draft changed or is no longer in the previous step. Reopen that workflow and check the selection.',409);
    return pool.get(ref);
  });
}
