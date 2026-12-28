import {StudioError} from '../studio-fields.mjs';
import {findSpecialist,specialistConsultant} from '../specialist-roster.mjs';
import {draftStamp} from './critique-store.mjs';
import {approvalWording} from './claims.mjs';
import {readContribution,fieldList} from './contribution.mjs';

// Only the signed-in Team room and Studio guide read these projections. Individual chat,
// planner exports and future assignments do not inherit project work.
const linked=`FROM creative_discussion d
  JOIN mission m ON m.id=d.mission_id AND m.project_id=d.project_id
  JOIN mission_task t ON t.mission_id=m.id
  LEFT JOIN mission_run r ON r.task_id=t.id
  LEFT JOIN workflow_review rev ON d.subject GLOB 'redraft.*' AND rev.mission=substr(d.subject,9,36)
    AND rev.project_id=d.project_id
  JOIN crew_workflow w ON w.project_id=d.project_id AND w.id=CASE
    WHEN d.subject GLOB 'workflow.*' THEN substr(d.subject,10,36) ELSE rev.workflow END
  WHERE d.project_id=? AND t.agent_id=? AND t.action='plan'`;
const roleId="t.input->>'$.specialistWork.roleId'";
const roleFilter=linked+' AND '+roleId+'=?';

export function crewCounts(db,p){
  return db.prepare(`SELECT ${roleId} AS role,COUNT(*) AS assignments,MAX(t.rowid) AS recent,
    sum(CASE WHEN r.state='completed' THEN 1 ELSE 0 END) AS completed
    ${linked} GROUP BY role`).all(p,specialistConsultant.id);
}

function participants(db){
  return db.prepare(`SELECT t.id,t.specialist,t.position,${roleId} AS role,r.state,r.answer,j.result,
    t.input->'$.canvasQuestion.contribution.fixed' AS fixed,
    t.input->>'$.canvasQuestion.contribution.shape' AS shape,
    t.input->'$.canvasQuestion.routing.take' AS take,
    j.input->'$.specialistWork.delegatedTask.read' AS received
    FROM mission_task t JOIN mission m ON m.id=t.mission_id
    LEFT JOIN mission_run r ON r.task_id=t.id
    LEFT JOIN local_job j ON j.task_id=t.id AND j.id=r.delivery_id AND j.provider='ollama'
      AND j.status='completed' AND j.answer=r.answer
    WHERE m.project_id=? AND t.mission_id=? AND t.agent_id=? ORDER BY t.position`);
}

function handoffs(tasks,selected){
  const incoming=[],outgoing=[];
  for(const target of tasks){
    const planned=target.take?JSON.parse(target.take):[];
    const got=target.received?JSON.parse(target.received):[];
    if(!Array.isArray(planned))continue;
    for(const [i,slot] of planned.entries()){
      if(!slot||typeof slot.label!=='string')continue;
      const source=tasks.find(t=>t.id===slot.task&&t.position===slot.position&&t.position<target.position&&t.role===slot.from);
      if(!source||source!==selected&&target!==selected||source.shape!==slot.shape)continue;
      const label=slot.label;
      const proposal=source.draft?.fields[slot.key];
      const evidence=got?.[i];
      const passed=target.state==='completed'&&proposal!==undefined&&evidence?.author===source.specialist&&
        evidence.label===label&&evidence.proposal===proposal;
      const other=source===selected?target:source;
      const row={label,name:other.specialist,role:other.role,task:other.id,passed,...(passed&&{proposal})};
      if(target===selected)incoming.push(row);else outgoing.push(row);
    }
  }
  return {incoming,outgoing};
}

const pageSize=5;
// Group by an exact run, including separate corrections on one assignment.
// Only project members can read this page. Neither briefs nor raw responses
// belong in the floating editor. Keep the verified fields and their source.
export function projectProposals(db,p,before){
  const args=[p,specialistConsultant.id];
  const recent=linked+` AND t.input->>'$.canvasQuestion.contribution.shape'<>'lesson'
    AND r.state='completed'`;
  let limit=null;
  if(before!==null){
    const at=db.prepare('SELECT m.rowid AS n '+recent+' AND m.id=?').get(...args,before);
    if(!at)throw new StudioError('Open earlier replies from this project.',404);
    limit=at.n;
  }
  const groups=db.prepare(`SELECT w.id,w.version,w.definition->>'$.title' AS name,
    m.id AS mission,m.created_at AS created,rev.mission IS NOT NULL AS revision
    ${recent} AND (? IS NULL OR m.rowid<?)
    GROUP BY m.id,w.id ORDER BY m.rowid DESC LIMIT 6`).all(...args,limit,limit);
  const query=participants(db);
  const items=groups.slice(0,5).map(run=>{
    const proposals=[];
    for(const task of query.all(p,run.mission,specialistConsultant.id)){
      const contribution=readContribution(task);
      if(!contribution||contribution.shape==='lesson')continue;
      const stamp=draftStamp({id:task.id,specialist:task.specialist,contribution});
      const steps=fieldList(contribution.shape).map(([key,label])=>{
        const value=contribution.fields[key];
        if(contribution.held?.includes(key))return [label+' · Creator',value];
        return [approvalWording(value)?label+' · Mentions approval, check your decisions':label,value];
      });
      proposals.push({task:task.id,name:task.specialist,stamp,steps});
    }
    return {...run,proposals};
  });
  return {items,before:groups.length>5?items.at(-1).mission:null};
}

export function roleAssignments(db,p,role,before){
  if(!findSpecialist(role))throw new StudioError('Choose a Studio specialist.',404);
  const args=[p,specialistConsultant.id,role];
  let limit=null;
  if(before!==null&&before!==undefined){
    if(typeof before!=='string'||before.length!==36)throw new StudioError('Open a previous assignment from this page.');
    const cursor=db.prepare('SELECT t.rowid AS n '+roleFilter+' AND t.id=?').get(...args,before);
    if(!cursor)throw new StudioError('Open a previous assignment from this project.',404);
    limit=cursor.n;
  }
  const entries=db.prepare(`SELECT w.id AS workflow,w.version,w.definition->>'$.title' AS title,
    m.id AS mission,t.id AS task,m.state,m.created_at AS created,rev.mission IS NOT NULL AS revision
    ${roleFilter} AND (? IS NULL OR t.rowid<?) ORDER BY t.rowid DESC LIMIT ?`)
    .all(...args,limit,limit,pageSize+1);
  const query=participants(db);
  const items=entries.slice(0,pageSize).map(row=>{
    const tasks=query.all(p,row.mission,specialistConsultant.id);
    for(const t of tasks)t.draft=readContribution(t);
    const mine=tasks.find(t=>t.id===row.task);
    const stamp=mine.draft?draftStamp({id:mine.id,specialist:mine.specialist,contribution:mine.draft}):null;
    return {...row,role,stamp,state:mine.state??row.state,draft:mine.draft,...handoffs(tasks,mine)};
  });
  return {earlier:!!limit,items,next:entries.length>pageSize?items.at(-1).task:null};
}
