import {StudioError} from '../studio-fields.mjs';
import {draftStamp} from '../workspace/critique-store.mjs';
import {actorForms,actorShapes,actorSetting} from './roles.mjs';

// Every option and credit is rebuilt from a verified mission reply. A
// suggested control never comes from an unbounded text field.
export function proposals(threads,{forms=actorForms,shapes=actorShapes,setting=actorSetting}={},hints=[]){
  const runs=[];
  for(const thread of threads){
    const people=[];
    if(!thread.mission)continue;
    for(const task of thread.tasks){
      const {role,contribution:c}=task;
      if(!c||!Object.hasOwn(shapes,role)||shapes[role]!==c.shape)continue;
      const slots=forms[c.shape];
      const notes=[],settings=[];
      const stamp=draftStamp(task);
      for(const [field,label] of slots){
        const text=c.fields[field];
        const option=setting(c.shape,field,text);
        if(option)settings.push({...option,token:stamp+'.'+field,mission:thread.mission,task:task.id,
          name:task.specialist,label,text,held:!!c.held?.includes(field)});
        else notes.push({label,text});
      }
      const differences=hints.filter(h=>h.role===role&&!c.held?.includes(h.key)&&
        Object.hasOwn(c.fields,h.key)&&h.value!==c.fields[h.key]).map(h=>({label:h.label,request:h.value,proposal:c.fields[h.key]}));
      if(settings.length)people.push({task:task.id,name:task.specialist,notes,settings,differences,check:c.fields.check,handoff:c.fields.handoff});
    }
    if(people.length)runs.push({mission:thread.mission,people});
  }
  return runs;
}

export function validSelection(keys,limit=9){
  if(!Array.isArray(keys)||keys.length>limit||new Set(keys).size!==keys.length||
    keys.some(key=>typeof key!=='string'||key.length>120))throw new StudioError('Check the selected stage directions.');
}
export function verifyChoices(runs,prior,keys,data){
  const sources=new Map([...prior,...runs.flatMap(r=>r.people.flatMap(p=>p.settings))].map(v=>[v.token,v]));
  const chosen=[],controls=new Set();
  for(const token of keys){
    const option=sources.get(token);
    if(!option)throw new StudioError('This reply changed or is no longer visible. Reopen the team or clear credits to keep your edits.',409);
    const current=option.control.startsWith('look.')?data.look[option.control.slice(5)]:data[option.control];
    if(controls.has(option.control)||current!==option.value){
      throw new StudioError('Keep just one matching contributor per setting. Clear credits to keep your edits.',409);
    }
    controls.add(option.control);
    chosen.push(option);
  }
  return chosen;
}
