import {selectedParts,sourceKey} from './handoff.mjs';
import {StudioError} from '../studio-fields.mjs';
import {edition} from './critique.mjs';

// Resolve the selection against the current replies, never client-supplied
// text or a task id from an unrelated workflow. Only the chosen field is
// eligible for a correction. Other roles can supply evidence for comparison.
export function lineupPacket({lineup,groups},take,target,focus){
  const parts=selectedParts(groups.flatMap(g=>g.parts),take);
  const subject=parts.find(part=>sourceKey(part)===target);
  if(!subject||subject.fixed||['check','handoff'].includes(subject.field))
    throw new StudioError('Choose a selected proposal that the specialist can revise.');
  if(parts.reduce((n,part)=>n+part.value.length,0)>4700)
    throw new StudioError('Keep the review under 4,700 characters by selecting fewer fields.');
  const tasks=new Map(),sources={},links={},positions={};
  let anchor;
  for(const part of parts){
    if(!tasks.has(part.task))tasks.set(part.task,'D'+(tasks.size+1));
    const draft=tasks.get(part.task);
    const key=draft+'.'+part.field;
    links[draft]=part.task;
    positions[draft]=part.source.position;
    sources[key]={role:part.author,text:part.value,...(part.fixed&&{fixed:true})};
    if(part===subject)anchor=key;
  }
  return {id:subject.source.workflow,title:'Crew review · Step '+subject.source.position,
    packet:{edition,sources,links,focus,brief:'',target:anchor,lineup:lineup.id,positions}};
}
