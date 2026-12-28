import {StudioError} from '../studio-fields.mjs';
import {sourceParts,selectedParts} from './handoff.mjs';
import {workflows} from './workflows.mjs';
import {findSpecialist} from '../specialist-roster.mjs';

// Each slot contributes the most recent structured response per specialist
// in the workflow's recent discussions. Forwarded inputs are not new work.
export function lineupReplies(lineup,details){
  const groups=[];
  for(const {position,work} of lineup.rows){
    if(!work?.mission)continue;
    const {threads}=details(work.id);
    const delivered=new Set();
    for(const thread of threads){
      for(const task of thread.tasks){
        if(!task.contribution||delivered.has(task.role))continue;
        const fields=sourceParts({entry:{plan:{}},threads:[{...thread,tasks:[task]}]});
        if(!fields.length)continue;
        delivered.add(task.role);
        groups.push({position,title:work.title,workflow:work.id,role:task.role,
          parts:fields.map(part=>({...part,source:{lineup:lineup.id,position,workflow:work.id}}))});
      }
    }
  }
  return {lineup,groups};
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
