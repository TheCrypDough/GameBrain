import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {suggestConnections,suggestedPasses} from '../workspace/connections/suggest.mjs';
import {genreTeams} from '../workspace/genre-teams.mjs';
import {passage} from '../workspace/handoff.mjs';
import {decisionFields,triples} from '../workspace/decisions.mjs';
import {inLineup} from '../workspace/lineup-transaction.mjs';
import {verify} from './checks.mjs';

export const ruleSchema=`
  CREATE TABLE IF NOT EXISTS rule_trial(
    workflow TEXT PRIMARY KEY REFERENCES crew_workflow(id),
    edition INTEGER NOT NULL CHECK(edition=1),
    settings TEXT NOT NULL CHECK(json_valid(settings)),
    connected INTEGER NOT NULL CHECK(connected IN (0,1)),
    solution INTEGER NOT NULL CHECK(solution IN (0,1))
  ) STRICT;
  PRAGMA user_version=219;
`;

function check(condition,message='Check the rule settings.',status=400){
  if(!condition)throw new StudioError(message,status);
}

function subject(plan){
  if(!plan||plan.need||plan.teach||plan.meeting)return;
  const solo=plan.key==='solo';
  const topic=genreTeams.find(t=>solo?t.role===plan.jobs[0]?.[0]:t.key===plan.key);
  if(!topic)return;
  const row=decisionFields(plan).find(s=>s.id===topic.role);
  if(row?.shape==='craft-'+topic.role)return {key:topic.key,row};
}

export function ruleTrials(db,write,open,keep){
  const record=db.prepare('SELECT * FROM rule_trial WHERE workflow=?');
  const retry=db.prepare('SELECT id FROM crew_workflow WHERE project_id=? AND request=?');
  function card(entry){
    const topic=subject(entry.plan);
    if(topic&&!entry.revised)return {key:topic.key,saved:!!record.get(entry.id)};
  }
  function inspect(p,id){
    const entry=open(p,id);
    const {plan}=entry,topic=subject(plan);
    check(topic&&!entry.revised,'Open an unchanged genre assignment in this project.',409);
    const {row,key}=topic;
    const fields=row.fields.map(([field,label,limit])=>({field,label,limit}));
    const existing=plan.locks??[];
    const saved=record.get(id);
    const wiring=plan.sequence?[]:suggestConnections(plan);
    return {id,key,name:findSpecialist(row.id).name,role:row.id,version:entry.version,brief:plan.brief,
      fields,existing,wiring,connected:!!plan.sequence,
      inputs:(plan.inputs??[]).map(item=>({field:item.field,text:passage(item)})),
      saved:saved?{settings:JSON.parse(saved.settings),solution:!!saved.solution}:null};
  }
  function save(p,parent,body){
    check(body&&typeof body==='object'&&!Array.isArray(body)&&
      Object.keys(body).length===6&&['request','settings','facts','wire','replace','solution'].every(key=>Object.hasOwn(body,key))&&
      ['wire','replace','solution'].every(k=>typeof body[k]==='boolean')&&typeof body.request==='string'&&
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(body.request));
    return inLineup(db,write,token=>{
      const {key,role,wiring,existing,inputs}=inspect(p,parent);
      check(!body.wire||wiring.length>0);
      check(key==='puzzle'||!body.solution);
      let checked;
      try{checked=verify(key,body.settings);}catch(error){throw new StudioError(error.message);}
      check(checked.ok,'Choose a solvable puzzle that needs at least one move.');
      const facts={...checked.facts};
      if(!body.solution){
        delete facts.solution;
        check(key!=='puzzle'||!inputs.some(r=>r.field==='solution'),
          'This assignment carries a solution from an earlier draft. Remove that input first or explicitly share the solution.',409);
        check(key!=='puzzle'||!existing.some(r=>r.role===role&&r.key==='solution'),
          'This plan already shares the solution. Replace it here or remove the fixed solution first.',409);
      }
      check(JSON.stringify(body.facts)===JSON.stringify(facts),'The results changed. Check the settings and try again.',409);
      const changing=f=>f.role===role&&Object.hasOwn(facts,f.key);
      check(body.replace||!existing.some(f=>changing(f)&&facts[f.key]!==f.value),
        'Review the fixed words you want to replace before saving.',409);
      const values=[...triples(existing.filter(f=>!changing(f))),...Object.entries(facts).map(([k,v])=>[role,k,v])];
      const prior=retry.get(p,body.request);
      if(prior){
        const linked=open(p,prior.id),saved=record.get(prior.id);
        check(saved&&linked.parent===parent&&saved.connected===Number(body.wire)&&saved.solution===Number(body.solution)&&
          saved.settings===JSON.stringify(checked.settings),'Open the earlier result before changing this check.',409);
        return {id:linked.id,request:body.request};
      }
      const result=keep(p,{request:body.request,parent,plan:{key:'decisions',values}},token,
        body.wire?{passes:suggestedPasses(wiring)}:undefined);
      db.prepare('INSERT INTO rule_trial(workflow,edition,settings,connected,solution) VALUES(?,1,?,?,?)')
        .run(result.id,JSON.stringify(checked.settings),Number(body.wire),Number(body.solution));
      return {id:result.id,request:body.request};
    });
  }
  return {card,inspect,save};
}
