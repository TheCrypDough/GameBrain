import {StudioError} from '../studio-fields.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {approvedReading} from './critique.mjs';
import {readContribution} from './contribution.mjs';

export function revisionTargets(packet,{at,against,owner}){
  const matches=Object.keys(packet.sources).filter(key=>packet.sources[key].role===owner);
  if(packet.target)return at===packet.target&&matches.includes(at)&&!packet.sources[at].fixed?[at.split('.')[0]]:[];
  const cited=[at,against].filter(k=>matches.includes(k));
  return [...new Set((cited.length?cited:matches).filter(k=>!packet.sources[k].fixed).map(k=>k.split('.')[0]))];
}

function requestInfo(db,p,mission){
  const row=read(db,p,mission);
  if(!row)return;
  const packet=JSON.parse(row.packet);
  const suggestion=approvedReading(packet,row);
  if(!suggestion)return;
  return {row,packet,suggestion,targets:revisionTargets(packet,suggestion)};
}

export function revisionOptions(db,p,mission){
  const info=requestInfo(db,p,mission);
  if(info)return {owner:info.suggestion.owner,targets:info.targets,
    ...(info.packet.target&&{proposal:info.suggestion})};
}

// A return always resolves through the exact completed improvement task.
// Names are display text. The recorded source task selects the role and form.
function read(db,p,mission){
  const row=db.prepare(`SELECT w.workflow,c.version,t.id AS verdict,t.input->'$.council.packet' AS packet,r.answer,j.result
    FROM workflow_review w JOIN crew_workflow c ON c.id=w.workflow AND c.project_id=w.project_id
    JOIN mission_task t ON t.mission_id=w.mission AND t.position=3 AND t.input->>'$.council.seat'='improvement'
    JOIN mission_run r ON r.task_id=t.id AND r.state='completed'
    JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id AND j.status='completed' AND j.provider='ollama' AND j.answer=r.answer
    WHERE w.project_id=? AND w.mission=?`).get(p,mission);
  return row;
}

export function returnSource(db,p,reference){
  const [mission,chosen,...rest]=reference.split('.');
  if(rest.length)return;
  const info=requestInfo(db,p,mission);
  if(!info)return;
  const {row,packet,suggestion,targets}=info;
  const {owner,change}=suggestion;
  const prefix=chosen??(targets.length===1?targets[0]:null);
  if(!prefix||!targets.includes(prefix))return;
  const source=packet.links[prefix];
  if(!source)return;
  const target=db.prepare(`SELECT t.specialist,t.input->>'$.specialistWork.roleId' AS role,
    t.input->'$.canvasQuestion.contribution.fixed' AS fixed,
      t.input->>'$.canvasQuestion.contribution.shape' AS shape,t.mission_id AS mission,
    r.state,r.answer,j.result FROM mission_task t
    JOIN creative_discussion d ON d.mission_id=t.mission_id AND d.project_id=?
    JOIN mission_run r ON r.task_id=t.id AND r.state='completed'
    JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id AND j.provider='ollama' AND j.status='completed' AND j.answer=r.answer
    WHERE t.id=?`).get(p,source);
  const data=target&&readContribution(target);
  if(!data||target.specialist!==owner||!findSpecialist(target.role))return;
  const old={},fixed={};
  for(const [key,value] of Object.entries(packet.sources)){
    if(!key.startsWith(prefix+'.'))continue;
    const field=key.slice(prefix.length+1);
    if(value.role!==owner||!Object.hasOwn(data.fields,field)||data.fields[field]!==value.text)return;
    old[field]=value.text;
    if(data.held?.includes(field))fixed[field]=value.text;
  }
  if(!Object.keys(old).length)return;
  // The judges saw only the selected excerpts. Once the creator opens a
  // separate return, preserve the original author's other craft fields.
  if(packet.target){
    if(packet.target!==suggestion.at||packet.sources[packet.target]?.fixed)return;
    for(const [name,text] of Object.entries(data.fields)){
      if(name==='check'||name==='handoff')continue;
      old[name]=text;
      if(data.held?.includes(name))fixed[name]=text;
    }
  }
  const cited=[suggestion.at,suggestion.against].find(k=>k.startsWith(prefix+'.')&&!packet.sources[k].fixed);
  const field=cited?.split('.')[1];
  return {workflow:row.workflow,version:row.version,role:target.role,owner,shape:target.shape,old,field,...(Object.keys(fixed).length&&{fixed}),verdict:row.verdict,
    brief:packet.brief,change,source,mission:target.mission,review:mission};
}

export const revisionRequest={
  label:'Revise a draft',
  reference:returnSource,
  view(store,p,id){
    const item=store.missions.critiques.returnSource(p,id);
    if(!item)throw new StudioError('Choose a completed draft review from this project.',404);
    const {workflow,version,role,owner,shape,old,brief,change}=item;
    const lines=[brief&&'Brief · '+brief,'Earlier draft',...Object.entries(old).map(([k,v])=>k+' · '+v)].filter(Boolean);
    const ask=(item.field?'Revise only '+item.field+'.':'Revise the draft.')+' Preserve all other rules. Proposed change · '+change;
    const draft=reviewQuestions(lines,{[role]:ask});
    if(draft.question.length>specialistMessageLimit)throw new StudioError('Open the workflow to prepare a shorter revision.',409);
    const revision={old,...(item.field&&{field:item.field})};
    return {title:'Revise with '+owner,version,...draft,revision,...(item.fixed&&{locked:{[role]:item.fixed}}),shapes:{[role]:shape},link:'/workspace/'+workflow+'#team-work',
      reopen:'Return to crew drafts',assembly:['Workflow '+version,'Suggested owner · '+owner,'Proposed change · '+change],
      disclosure:'The prepared message includes only the selected specialist’s draft fields, the proposed change and any brief included in that review. Edit before sending. The original stays available. An edited question starts an open conversation.'};
  }
};
