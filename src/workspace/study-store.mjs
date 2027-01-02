import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {suggestConnections,suggestedPasses} from '../workspace/connections/suggest.mjs';
import {passage} from '../workspace/handoff.mjs';
import {decisionFields,triples} from '../workspace/decisions.mjs';
import {inLineup} from '../workspace/lineup-transaction.mjs';

function check(condition,message='Check the assignment settings.',status=400){
  if(!condition)throw new StudioError(message,status);
}

function subject(plan,topics){
  if(!plan||plan.need||plan.teach||plan.meeting)return;
  const solo=plan.key==='solo';
  const topic=topics.find(t=>solo?t.role===plan.jobs[0]?.[0]:t.key===plan.key);
  if(!topic)return;
  const row=decisionFields(plan).find(s=>s.id===topic.role);
  if(row?.shape==='craft-'+topic.role)return {key:topic.key,row};
}

// A study is a private child of one workflow. Recompute the proposed words
// on the host before they can become fixed instructions in the next draft.
export function studyAssignments(db,write,open,keep,{topics,record,describe,accept,remember,choices,editor,extra=[],optional=[]}){
  const flags=['wire','replace',...extra];
  const keys=['request','settings','facts',...flags];
  const retry=db.prepare('SELECT id FROM crew_workflow WHERE project_id=? AND request=?');
  function card(entry){
    const topic=subject(entry.plan,topics);
    if(topic&&!entry.revised)return {key:topic.key,saved:!!record.get(entry.id)};
  }
  function inspect(p,id){
    const entry=open(p,id);
    const {plan}=entry,topic=subject(plan,topics);
    check(topic&&!entry.revised,'Open an unchanged specialist assignment in this project.',409);
    const {row,key}=topic;
    const fields=row.fields.map(([field,label,limit])=>({field,label,limit}));
    const existing=plan.locks??[];
    const saved=record.get(id);
    const wiring=plan.sequence?[]:suggestConnections(plan);
    return {id,key,name:findSpecialist(row.id).name,role:row.id,version:entry.version,brief:plan.brief,
      fields,existing,wiring,connected:!!plan.sequence,
      inputs:(plan.inputs??[]).map(item=>({field:item.field,text:passage(item)})),
      saved:saved?describe(saved):null};
  }
  function save(p,parent,body,transaction){
    check(body&&typeof body==='object'&&!Array.isArray(body)&&
      Object.keys(body).every(k=>k==='choice'||keys.includes(k)||optional.includes(k))&&keys.every(key=>Object.hasOwn(body,key))&&
      flags.every(k=>typeof body[k]==='boolean')&&typeof body.request==='string'&&
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(body.request));
    return inLineup(db,write,token=>{
      const source=inspect(p,parent);
      const {role,wiring,existing}=source;
      check(!body.wire||wiring.length>0);
      const {facts,accepted}=accept(source,body,check);
      check(JSON.stringify(body.facts)===JSON.stringify(facts),'The results changed. Check the settings and try again.',409);
      const changing=f=>f.role===role&&Object.hasOwn(facts,f.key);
      check(body.replace||!existing.some(f=>changing(f)&&facts[f.key]!==f.value),
        'Review the fixed words you want to replace before saving.',409);
      const values=[...triples(existing.filter(f=>!changing(f))),...Object.entries(facts).map(([k,v])=>[role,k,v])];
      const prior=retry.get(p,body.request);
      if(prior){
        const linked=open(p,prior.id),saved=record.get(prior.id);
        check(saved&&linked.parent===parent&&saved.connected===Number(body.wire)&&
          JSON.stringify(describe(saved))===JSON.stringify(accepted),'Open the earlier result before changing this check.',409);
        choices.retry(p,linked,accepted.settings,body.choice);
        return {id:linked.id,request:body.request};
      }
      const result=keep(p,{request:body.request,parent,plan:{key:'decisions',values}},token,
        body.wire?{passes:suggestedPasses(wiring)}:undefined);
      remember(result.id,accepted,body.wire);
      if(Object.hasOwn(body,'choice'))choices.keep(p,parent,editor,accepted.settings,body.choice,result.id);
      return {id:result.id,request:body.request};
    },transaction);
  }
  return {card,inspect,save};
}
