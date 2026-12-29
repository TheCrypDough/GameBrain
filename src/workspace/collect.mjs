import {StudioError} from '../studio-fields.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {sourceParts,selectedParts} from './handoff.mjs';
import {workflows} from './workflows.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {selectedOption} from './precise.mjs';
import {directionCue} from './direction-cues.mjs';

export function exactComparison({entry,correctable},thread,task){
  if(!thread.sameOptions||task.contribution?.shape!=='compareRequest')return {};
  const {need,brief}=entry.plan;
  const answer=task.contribution.fields;
  if(answer.optionA!==need?.optionA||answer.optionB!==need?.optionB)return {};
  const pick=selectedOption(need,answer.pick);
  return pick?{comparison:{brief,pick,optionA:need.optionA,optionB:need.optionB,
    correctable:!entry.revised&&correctable?.space>0}}:{};
}

// Each slot contributes the most recent structured response per specialist
// in the workflow's recent discussions. Forwarded inputs are not new work.
export function recentContributions({threads}){
  const delivered=new Set(),groups=[];
  for(const thread of threads){
    for(const task of thread.tasks){
      if(!task.contribution||delivered.has(task.role))continue;
      const fields=sourceParts({entry:{plan:{}},threads:[{...thread,tasks:[task]}]});
      if(!fields.length)continue;
      delivered.add(task.role);
      groups.push({thread,task,fields});
    }
  }
  return groups;
}
export function lineupReplies(lineup,details){
  const groups=[];
  for(const {position,work} of lineup.rows){
    if(!work?.mission)continue;
    const current=details(work.id);
    for(const {thread,task,fields} of recentContributions(current)){
      const notes=fields.filter(part=>!part.fixed).flatMap(part=>{
        const text=directionCue(current.entry.plan.brief,part.value);
        return text?[[part.field,text]]:[];
      });
      groups.push({position,title:work.title,workflow:work.id,role:task.role,
        ...(notes.length&&{notes:new Map(notes)}),
        ...exactComparison(current,thread,task),
        parts:fields.map(part=>({...part,source:{lineup:lineup.id,position,workflow:work.id}}))});
    }
  }
  return {lineup,groups};
}

// A sheet is immutable. Rebuild the candidate text, credits and author
// labels from that edition, including when it is no longer the latest.
export function sheetReplies({id,workflow,version,snapshot},location){
  const {fields,links,sheet}=JSON.parse(snapshot);
  const {lineup,position}=location??{lineup:{id:'',rows:[]},position:0};
  const origin={id,workflow,version};
  const source={workflow,...(position&&{lineup:lineup.id,position})};
  const groups=[];
  for(const section of sheet.sections){
    const parts=[];
    for(const {key:field,label} of section.fields){
      const value=fields[field];
      if(!value)continue;
      const author=links[field]?.name??section.name+' (sheet edit)';
      const stamp=fingerprint([id,field,value,label,author]);
      parts.push({sheet:origin,source,field,label,author,stamp,value});
    }
    if(parts.length)groups.push({position,title:sheet.title,workflow,role:section.role,name:section.name,parts});
  }
  return {sheet:origin,lineup,groups};
}

export function gather({lineup,groups},to,keys){
  const inputs=selectedParts(groups.flatMap(g=>g.parts),keys);
  const selected=typeof to==='string'&&/^stage-[1-9]\d?$/u.test(to);
  const row=selected&&lineup.rows[Number(to.slice(6))-1];
  if(selected&&(!row||row.work||inputs.some(part=>part.source.position>=row.position))){
    throw new StudioError('Choose an open step after the selected teams, or start a separate workflow.',409);
  }
  const key=selected?row.key:to;
  if(typeof key!=='string'||!(workflows.has(key)||key.startsWith('@')&&findSpecialist(key.slice(1)))){
    throw new StudioError('Choose a receiving team or specialist.');
  }
  return {inputs,key,parent:inputs[0].source.workflow,
    ...(row&&{stage:{id:lineup.id,position:row.position,base:null}})};
}
