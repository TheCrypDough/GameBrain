import {isDeepStrictEqual} from 'node:util';
import {StudioError} from '../studio-fields.mjs';
import {fingerprint,isSubscription} from '../subscriptions/host.mjs';
import {canConsultSpecialists,specialistConsultant} from '../specialist-roster.mjs';
import {roleSkill} from '../role-skills.mjs';

// A connected workflow cites particular task IDs and field receipts. Archive
// the stopped run under that ID and use a distinct provider request for the
// next attempt. A retry never rewrites the approved task or a finished run.
export const workflowRetrySchema=`
  CREATE TABLE IF NOT EXISTS workflow_retry (
    task_id TEXT NOT NULL REFERENCES mission_task(id),
    attempt INTEGER NOT NULL CHECK(attempt>1),
    review_key TEXT NOT NULL,
    run TEXT NOT NULL CHECK(json_valid(run)),
    requested_at INTEGER NOT NULL,
    PRIMARY KEY(task_id,attempt)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS workflow_retry_receipt ON workflow_retry(review_key);
  PRAGMA user_version=265;
`;

const stopped=new Set(['failed','interrupted']);
const stale=()=>new StudioError('Reopen the workflow to check the latest attempts, permissions and crew.',409);
export function workflowRetries({db,write,scope,workflows}){
  const history=db.prepare(`SELECT t.specialist,a.attempt,a.requested_at,a.run->>'$.state' AS state,
    a.run->>'$.delivery_id' IS NOT NULL AS delivered FROM workflow_retry a
    JOIN mission_task t ON t.id=a.task_id JOIN mission m ON m.id=t.mission_id
    WHERE m.project_id=? AND m.id=? ORDER BY a.rowid DESC LIMIT 40`);
  const prior=db.prepare('SELECT max(attempt) AS number FROM workflow_retry WHERE task_id=?');
  const attempt=task=>prior.get(task).number??1;
  const statement=db.prepare(`SELECT m.scope_id,m.approved_by,m.state,m.goal,d.subject,w.id AS workflow,w.definition,
    (SELECT state FROM workflow_decision WHERE workflow=w.id ORDER BY rowid DESC LIMIT 1) AS decision
    FROM mission m JOIN creative_discussion d ON d.project_id=m.project_id AND d.mission_id=m.id
    JOIN crew_workflow w ON w.id=substr(d.subject,10) AND w.project_id=m.project_id AND d.subject='workflow.'||w.id
    WHERE m.project_id=? AND m.id=? AND m.title='Connected crew'`);
  const tasks=db.prepare(`SELECT t.id,t.agent_id,t.action,t.position,t.specialist,t.instructions,t.input,r.state,
      r.delivery_id,r.request_id,r.updated_at,r.answer,r.last_error,r.lease_token,j.status AS provider_state,j.result
    FROM mission_task t LEFT JOIN mission_run r ON t.id=r.task_id
    LEFT JOIN local_job j ON j.task_id=t.id AND j.id=r.delivery_id AND j.provider='ollama'
    WHERE t.mission_id=? ORDER BY t.position`);
  function prepare(p,id,options){
    const origin=statement.get(p,id);
    if(!origin||origin.state!=='ready')return;
    const rows=tasks.all(id).map(t=>({...t,input:JSON.parse(t.input),attempt:attempt(t.id)}));
    const missing=rows.filter(t=>stopped.has(t.state));
    if(!missing.length||rows.some(t=>t.lease_token||t.state!=='completed'&&!stopped.has(t.state)))return;
    const current=scope(p);
    if(current?.id!==origin.scope_id||!canConsultSpecialists(current)||
      current.mode==='mission'&&!origin.approved_by)return {reason:'Planning permissions changed. Reopen the crew before continuing.'};
    if(origin.decision&&origin.decision!=='continue')return {reason:'Check the current decision on this workflow before retrying.'};
    workflows.checkDecisions(p,id);
    const first=rows[0];
    if(!first||rows.length<2||!first.input?.canvasQuestion?.delegate||
      rows.some((t,i)=>t.agent_id!==specialistConsultant.id||t.action!=='plan'||!t.input?.reviewOnly||
        t.position!==i+1||t.input.workspace!==current.workspace||t.input.canvasQuestion?.scopeId!==current.id||
        i>0&&(!t.input.canvasQuestion?.routing||!t.input.canvasQuestion.contribution||t.input.canvasQuestion.leadTask!==first.id)||
        t.state==='completed'&&(!t.answer||t.provider_state!=='completed'||!t.result)||
        stopped.has(t.state)&&t.delivery_id&&!stopped.has(t.provider_state)))return;
    for(const {input} of missing){
      if(!isDeepStrictEqual(input.specialistSkill,roleSkill(input.specialistWork.roleId)?.pin))
        return {reason:'A specialist method changed. Open a new workflow draft.'};
      if(!input.specialistModel&&options.required)
        return {reason:'The original local model is unavailable. Review the crew in a new draft.'};
    }
    const key=fingerprint([p,id,origin,current.id,rows,options.defaultModel]);
    return {key,rows,missing};
  }
  function view(p,id,options={}){
    const log=history.all(p,id);
    let found;
    try{found=prepare(p,id,options);}
    catch(error){
      if(!(error instanceof StudioError))throw error;
      found={reason:error.message};
    }
    if(!log.length&&!found)return;
    const choices=found?.missing?.map(t=>({name:t.specialist,number:t.attempt+1,
      model:t.input.specialistModel,online:isSubscription(t.input.specialistModel?.provider)}));
    return {log,choices,key:found?.key,reason:found?.reason,defaultModel:options.defaultModel,
      saved:found?.rows&&found.rows.length-choices.length};
  }
  function retry(p,id,key,options={},validate=()=>{}){
    return write(()=>{
      if(db.prepare(`SELECT 1 FROM workflow_retry a JOIN mission_task t ON t.id=a.task_id
        JOIN mission m ON m.id=t.mission_id WHERE a.review_key=? AND m.id=? AND m.project_id=?`).get(key,id,p))return;
      const offer=prepare(p,id,options);
      if(!offer?.key||key!==offer.key)throw stale();
      const archive=db.prepare('INSERT INTO workflow_retry (task_id,attempt,review_key,run,requested_at) VALUES (?,?,?,?,?)');
      const run=db.prepare('SELECT * FROM mission_run WHERE task_id=?');
      const queue=db.prepare(`UPDATE mission_run SET state='sending',delivery_id=NULL,request_id=NULL,answer=NULL,
        attention_count=NULL,last_error=NULL,first_sent_at=NULL,next_at=0,lease_until=0,lease_token=NULL,updated_at=?
        WHERE task_id=? AND state IN ('failed','interrupted') AND lease_token IS NULL`);
      const now=Date.now();
      for(const t of offer.missing){
        validate({agentId:t.agent_id,specialist:t.specialist,action:t.action,instructions:t.instructions},t.input);
        archive.run(t.id,t.attempt+1,key,JSON.stringify(run.get(t.id)),now);
        if(!queue.run(now,t.id).changes)throw stale();
      }
    });
  }
  return {view,retry,attempt};
}
