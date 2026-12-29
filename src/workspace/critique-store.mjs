import {createHash} from 'node:crypto';
import {canConveneCouncil,councilSeats,councilSpecialist} from '../review-council.mjs';
import {StudioError} from '../studio-fields.mjs';
import {lineupPacket} from './lineup-review.mjs';
import {edition} from './critique.mjs';
import {returnSource,revisionOptions} from './redraft.mjs';

export const critiqueSchema=`
  CREATE TABLE IF NOT EXISTS workflow_review(
    mission TEXT PRIMARY KEY REFERENCES mission(id),
    project_id TEXT NOT NULL REFERENCES project(id),
    workflow TEXT NOT NULL REFERENCES crew_workflow(id),
    request TEXT NOT NULL, signature TEXT NOT NULL,
    UNIQUE(project_id,request)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS critiques_by_workflow ON workflow_review(workflow);
  PRAGMA user_version=175;
`;

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const draftStamp=task=>hash([task.id,task.specialist,task.contribution]);
function check(ok,msg,status=400){
  if(!ok)throw new StudioError(msg??'Check the draft review fields.',status);
}
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(v);
function keys(obj,names){
  return obj&&typeof obj==='object'&&Object.keys(obj).length===names.length&&names.every(k=>Object.hasOwn(obj,k));
}
function wrap({entry,threads},order,includeBrief,focus){
  const pool=threads.flatMap(t=>t.tasks);
  const sources={},links={};
  let size=0;
  for(const [i,[id,stamp]] of order.entries()){
    const task=pool.find(row=>row.id===id);
    check(task?.contribution&&draftStamp(task)===stamp,'One of the selected drafts changed or is no longer visible. Reopen the workflow to choose again.',409);
    const draft='D'+(i+1);
    links[draft]=id;
    for(const [k,text] of Object.entries(task.contribution.fields)){
      if(k==='check'||k==='handoff')continue;
      sources[draft+'.'+k]={role:task.specialist,text,...(task.contribution.held?.includes(k)&&{fixed:true})};
      size+=text.length;
    }
  }
  check(size<=4700,'Choose fewer drafts for one review. Keep the text under 4,700 characters.');
  return {edition,sources,links,focus,brief:includeBrief?entry.plan.brief:''};
}

export function crewCritiques({db,write,scope,workflows,create,insertTask,startReady}){
  function prepare(body){
    check(uuid(body.request)&&uuid(body.scope)&&typeof body.focus==='string');
    const focus=body.focus.trim().replace(/\s+/gu,' ');
    check(focus.length<=300&&focus.isWellFormed()&&!/\p{Cc}/u.test(focus),'Use a short review question.');
    return focus;
  }
  function request(p,id,body){
    check(keys(body,['request','scope','drafts','includeBrief','focus']));
    const focus=prepare(body);
    const {drafts,includeBrief}=body;
    check(typeof includeBrief==='boolean');
    check(Array.isArray(drafts)&&drafts.length>0&&drafts.length<=6,'Choose one to six drafts.');
    check(drafts.every(row=>keys(row,['id','stamp'])&&uuid(row.id)&&typeof row.stamp==='string'&&/^[a-f0-9]{64}$/u.test(row.stamp)));
    check(new Set(drafts.map(row=>row.id)).size===drafts.length,'Choose each draft once.');
    const order=drafts.map(({id,stamp})=>[id,stamp]);
    const signature=hash([id,body.scope,order,includeBrief,focus]);
    return start(p,body,signature,()=>{
      const details=workflows.details(p,id);
      return {id,title:'Draft review · Workflow '+details.entry.version,packet:wrap(details,order,includeBrief,focus)};
    });
  }
  function compare(p,body){
    check(keys(body,['request','scope','lineup','take','target','focus']));
    const focus=prepare(body);
    check(uuid(body.lineup)&&Array.isArray(body.take)&&body.take.length<=6&&
      body.take.every(k=>typeof k==='string'&&k.length<200)&&typeof body.target==='string'&&body.take.includes(body.target));
    const signature=hash(['lineup',body.lineup,body.scope,body.take,body.target,focus]);
    return start(p,body,signature,()=>lineupPacket(workflows.replies(p,body.lineup),body.take,body.target,focus));
  }
  function start(p,body,signature,resolve){
    return write(()=>{
      const prior=db.prepare('SELECT mission,signature FROM workflow_review WHERE project_id=? AND request=?').get(p,body.request);
      if(prior){
        check(prior.signature===signature,'This request already started a different review. Reopen the workflow.',409);
        return prior.mission;
      }
      const active=scope(p);
      check(canConveneCouncil(active)&&active.id===body.scope,'Check the current project permissions for the local review council.',409);
      const {id,title,packet}=resolve();
      const mission=create(p,{title,
        goal:'Compare the selected proposals independently. Reconcile the readings and suggest one specific revision or detail to keep, plus a test. The creator decides.'});
      db.prepare('INSERT INTO workflow_review VALUES(?,?,?,?,?)').run(mission,p,id,body.request,signature);
      for(const [position,[seat,role]] of Object.entries(councilSeats).entries()){
        insertTask(mission,position+1,{specialist:role.name,agentId:councilSpecialist.id,
          action:'plan',instructions:role.guidance},{workspace:active.workspace,
          council:{seat,packet,reviewScope:active.id,workflow:id}});
      }
      if(active.mode==='yolo')startReady(mission,active);
      return mission;
    });
  }
  function recent(p,id){
    workflows.open(p,id);
    return readings(p,'w.workflow=?',id);
  }
  function forLineup(p,id){
    check(uuid(id));
    return readings(p,"t.input->>'$.council.packet.lineup'=?",id);
  }
  function readings(p,condition,id){
    const items=db.prepare(`SELECT m.id,m.state,m.created_at,w.workflow,t.input->'$.council.packet' AS packet
      FROM workflow_review w JOIN mission m ON m.id=w.mission AND m.project_id=w.project_id
      JOIN mission_task t ON t.mission_id=m.id AND t.position=1
      WHERE w.project_id=? AND ${condition} ORDER BY w.rowid DESC LIMIT 8`).all(p,id);
    for(const row of items){
      row.packet=JSON.parse(row.packet);
      row.revise=revisionOptions(db,p,row.id);
      row.readings=db.prepare(`SELECT t.id,t.specialist,r.state,r.answer FROM mission_task t
        LEFT JOIN mission_run r ON r.task_id=t.id WHERE t.mission_id=? ORDER BY t.position`).all(row.id);
    }
    return items;
  }
  return {request,compare,recent,forLineup,returnSource:(p,id)=>returnSource(db,p,id)};
}
