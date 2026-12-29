import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {expectedShape} from './deliverable.mjs';
import {fieldList} from './contribution.mjs';
import {sourceKey,sourceParts} from './handoff.mjs';
import {inLineup} from './lineup-transaction.mjs';
import {canReconnect} from './sequence.mjs';
import {canCarry} from './decisions.mjs';
import {productionRoute,routeSteps} from './production-route.mjs';
import {standard,prepared,workflowMessage} from './store.mjs';

export const transferSchema=`
  CREATE TABLE IF NOT EXISTS lineup_transfer(
    call_id TEXT NOT NULL REFERENCES lineup_call(id),
    position INTEGER NOT NULL,
    lineup TEXT NOT NULL REFERENCES crew_lineup(id),
    upstream INTEGER NOT NULL CHECK(upstream>0 AND upstream<position),
    outputs TEXT NOT NULL CHECK(json_valid(outputs)),
    stamp TEXT NOT NULL, method TEXT NOT NULL CHECK(method IN ('separate','ordered')),
    state TEXT NOT NULL CHECK(state IN ('waiting','paused','prepared','held','stopped')),
    reason TEXT, generation INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(call_id,position)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS active_transfer ON lineup_transfer(lineup,position)
    WHERE state IN ('waiting','paused','held');
  CREATE INDEX IF NOT EXISTS pending_transfers ON lineup_transfer(state,call_id);
  PRAGMA user_version=194;
`;

function requireThat(ok,message='Choose an earlier selected team and a field to pass.',status=400){
  if(!ok)throw new StudioError(message,status);
}

export function exportable(plan){
  return plan.jobs.flatMap(([role,task])=>{
    const author=findSpecialist(role).name;
    const shape=expectedShape(plan.key,role,task);
    return fieldList(shape).map(([field,label,max])=>({role,field,author,label,max}));
  });
}

export function readTransfer(after,position,selected){
  if(Array.isArray(after?.sources)){
    const {sources}=after;
    requireThat(Object.keys(after).length===1&&sources.length>=2&&sources.length<=6);
    const groups=Map.groupBy(sources,part=>part?.position);
    requireThat(groups.size>=2,'Choose answers from at least two earlier steps.');
    for(const [step,entries] of groups){
      const fields=entries.map(entry=>{
        requireThat(entry&&Object.keys(entry).length===3);
        return {role:entry.role,field:entry.field};
      });
      readTransfer({position:step,fields},position,selected);
    }
    return {sources:sources.map(({position,role,field})=>({position,role,field}))};
  }
  requireThat(after&&typeof after==='object'&&Object.keys(after).length===2&&
    Number.isSafeInteger(after.position)&&after.position<position&&selected.has(after.position)&&
    Array.isArray(after.fields)&&after.fields.length>0&&after.fields.length<=3);
  const seen=new Set();
  const fields=after.fields.map(item=>{
    requireThat(item&&Object.keys(item).length===2&&typeof item.role==='string'&&typeof item.field==='string'&&
      item.role.length<=100&&item.field.length<=100);
    const identity=JSON.stringify([item.role,item.field]);
    requireThat(!seen.has(identity),'Pick each handoff field only once.');
    seen.add(identity);
    return {role:item.role,field:item.field};
  });
  return {position:after.position,fields};
}

function offered(source,fields){
  const options=exportable(source.plan);
  return fields.map(({role,field})=>{
    const match=options.find(r=>r.role===role&&r.field===field);
    requireThat(match,'Choose a field from the selected assignment.');
    return match;
  });
}

// A saved assignment can receive answers by making a new version. Never
// detach fixed fields, a source, a decision or an ordered exchange.
export function canReceive(row){
  if(!row.work)return true;
  return !row.work.decision&&!row.work.mission&&canCarry(row.plan)&&canReconnect(row.plan)&&Object.keys(row.plan).every(key=>
    ['key','brief','title','lead','goal','test','jobs','timing','locks','sequence'].includes(key)||
    key==='need'&&row.plan.key==='solo'&&['choice','make'].includes(row.plan.need?.type));
}

// Count the full upstream answer and its attribution, even when a
// specialist might send something shorter. Do not trim received words.
export function handoffSpace(key,media){
  const recipe=productionRoute(key);
  if(!recipe)return;
  const [before,,after]=routeSteps(key,recipe);
  const fixed=step=>standard(step,'',media);
  const first=exportable(fixed(before)).find(o=>o.role===recipe.start&&o.field===recipe.field);
  const crew=exportable(fixed(key));
  const last=recipe.answers.map(name=>crew.find(o=>o.role===recipe.owner&&o.field===name));
  if(!first||last.some(o=>!o))return;
  const team=fixed(key);
  const needed=total(team,[first])-workflowMessage(team).question.length;
  return {team:specialistMessageLimit-needed,brief:specialistMessageLimit-total(fixed(after),last)-1,
    role:recipe.owner,job:team.jobs.find(([role])=>role===recipe.owner)?.[1]};
}

function total(plan,inputs){
  const worst=inputs.map(item=>({...item,fixed:true,value:'x'.repeat(item.max)}));
  return workflowMessage({...plan,inputs:worst}).question.length;
}
export function fits(plan,inputs){
  return total(plan,inputs)<=specialistMessageLimit;
}

export function suggestedLinks(rows,recipe){
  if(!recipe||!rows.every(row=>row.stamp)||!rows.slice(1).every(canReceive))return;
  const {start,field,owner,answers}=recipe;
  const first=rows[0].options.find(o=>o.role===start&&o.field===field);
  const last=answers.map(name=>rows[1].options.find(o=>o.role===owner&&o.field===name));
  if(!first||last.some(f=>!f)||!fits(rows[1].plan,[first])||!fits(rows[2].plan,last))return;
  const justKeys=({role,field})=>({role,field});
  return [{position:1,fields:[justKeys(first)]},{position:2,fields:last.map(justKeys)}];
}

// Rebuild the same option at dispatch, including after a restart. Any
// change of assignment, routing, source fields or model invalidates it.
export function selectTeam(row,stamp){
  if(!row?.connected||row.connected.stamp!==stamp)return row;
  return {...row,stamp,plan:{...row.plan,sequence:row.connected.sequence}};
}

export function reserveTransfer(db,call,lineup,row,team,rows){
  requireThat(canReceive(row),'Use a plain, undecided assignment to receive these answers.');
  const {position,fields,sources}=team.after;
  const inputs=sources?sources.map(({position:step,role,field})=>({
    ...offered(rows[step-1],[{role,field}])[0],step
  })):offered(rows[position-1],fields);
  // Check the longest permitted value including the longer creator label.
  requireThat(fits(row.plan,inputs),
    'Fewer fields will fit in this request. Remove a field or shorten the brief.');
  db.prepare(`INSERT INTO lineup_transfer(call_id,position,lineup,upstream,outputs,stamp,method,state)
    VALUES(?,?,?,?,?,?,?,'waiting')`).run(call,row.position,lineup,sources?.[0].position??position,JSON.stringify(inputs),row.stamp,team.method);
  if(team.review)db.prepare('INSERT INTO handoff_review(id,call_id,position) VALUES(?,?,?)')
    .run(randomUUID(),call,row.position);
}

function signature(batch){
  return fingerprint(batch.map(({position,state,generation})=>[position,state,generation]));
}

export function pendingTransfers(db,p,id){
  const rows=db.prepare(`SELECT t.call_id AS batch,t.position,t.upstream,t.state,t.reason,t.generation,t.outputs,
    lm.mission,rv.id AS review_key,rv.stamp AS review_stamp FROM lineup_transfer t JOIN lineup_call c ON c.id=t.call_id
    LEFT JOIN handoff_review rv ON rv.call_id=t.call_id AND rv.position=t.position
    LEFT JOIN lineup_mission lm ON lm.call_id=t.call_id AND lm.position=t.upstream
    WHERE t.lineup=? AND c.project_id=? AND t.state IN ('waiting','paused','held')
    ORDER BY t.position`).all(id,p);
  for(const row of rows){
    if(row.review_key)row.review=row.review_stamp?row.review_key:'pending';
    delete row.review_key;
    delete row.review_stamp;
  }
  const groups=Map.groupBy(rows,r=>r.batch);
  const batches=[...groups].map(([batch,group])=>({batch,stamp:signature(group),
    positions:group.map(r=>r.position),paused:group.some(r=>r.state==='paused'),
    held:group.some(r=>r.state==='held'),waiting:group.some(r=>r.state==='waiting')}));
  return {batches,waiting:new Map(rows.map(r=>[r.position,{...r,outputs:JSON.parse(r.outputs)}]))};
}

export function controlTransfers(db,write,p,body){
  const {batch,action,stamp}=body??{};
  requireThat(body&&Object.keys(body).length===3&&typeof batch==='string'&&typeof stamp==='string'&&
    ['pause','resume','stop'].includes(action),'Choose a handoff action.');
  return write(()=>{
    const call=db.prepare('SELECT lineup FROM lineup_call WHERE project_id=? AND id=?').get(p,batch);
    requireThat(call,'Open a Producer room in this project.',404);
    const pending=pendingTransfers(db,p,call.lineup).batches.find(b=>b.batch===batch);
    requireThat(pending&&pending.stamp===stamp,'The handoffs changed. Refresh before continuing.',409);
    const next=action==='stop'?'stopped':action==='pause'?'paused':'waiting';
    const changes=db.prepare(`UPDATE lineup_transfer SET state=?,generation=generation+1
      WHERE call_id=? AND (state=? OR (?='stopped' AND state IN ('waiting','paused','held')))`)
      .run(next,batch,next==='waiting'?'paused':'waiting',next).changes;
    requireThat(changes,'Reopen the current handoff controls.',409);
    return {changes};
  });
}


function settled(db){
  // Claim only when every named parent in this batch is complete. Older
  // transfers name one parent in upstream and omit step on their fields.
  return db.prepare(`SELECT t.*,c.project_id AS project,c.mode,lm.mission,lm.workflow,m.scope_id
    FROM lineup_transfer t JOIN lineup_call c ON c.id=t.call_id AND c.lineup=t.lineup
    JOIN lineup_mission lm ON lm.call_id=t.call_id AND lm.position=t.upstream
    JOIN mission m ON m.id=lm.mission AND m.project_id=c.project_id
    WHERE t.state='waiting' AND NOT EXISTS (
      SELECT 1 FROM json_each(t.outputs) part WHERE NOT EXISTS (
        SELECT 1 FROM lineup_mission src JOIN mission parent ON parent.id=src.mission
        WHERE src.call_id=t.call_id AND src.position=coalesce(part.value->>'$.step',t.upstream)
          AND parent.project_id=c.project_id AND parent.state='ready'
          AND EXISTS(SELECT 1 FROM mission_task a WHERE a.mission_id=parent.id)
          AND NOT EXISTS(SELECT 1 FROM mission_task a LEFT JOIN mission_run r ON r.task_id=a.id
            WHERE a.mission_id=parent.id AND (a.action!='plan' OR r.state IS NULL OR r.state!='completed'))
      )
    )
    ORDER BY t.rowid LIMIT 1`).get();
}

function pickInputs(details,mission,promises){
  const thread=details.threads.find(r=>r.mission===mission);
  requireThat(thread,'The original replies are no longer in the recent discussion.',409);
  const parts=sourceParts({entry:{plan:{}},threads:[thread]});
  return promises.map(({role,field,label,author})=>{
    const task=thread.tasks.find(t=>t.role===role);
    const result=task&&parts.find(part=>part.task===task.id&&part.mission===mission&&part.field===field&&
      part.label===label&&part.author===author);
    requireThat(result,'A chosen field is missing from the original replies. Check the previous team.',409);
    return result;
  });
}

// Resolve every part against its original mission inside the same call.
// Keep the creator's chosen order, even when two steps used the same role.
function collect(db,workflows,pick,current){
  const origins=db.prepare(`SELECT src.workflow,src.mission,m.scope_id FROM lineup_mission src
    JOIN mission m ON m.id=src.mission AND m.project_id=? WHERE src.call_id=? AND src.position=?`);
  const loaded=new Map();
  const {project:p,lineup,call_id:call}=pick;
  return JSON.parse(pick.outputs).map(item=>{
    const position=item.step??pick.upstream;
    if(!loaded.has(position)){
      const origin=origins.get(p,call,position);
      const source=current.rows[position-1]?.work;
      requireThat(origin&&source?.id===origin.workflow&&source.mission===origin.mission&&
        source.decision!=='changes'&&origin.scope_id===current.scopeId,
        'The upstream step changed. Check the previous team.',409);
      loaded.set(position,{...origin,details:workflows.details(p,origin.workflow)});
    }
    const {workflow,mission,details}=loaded.get(position);
    const [part]=pickInputs(details,mission,[item]);
    return item.step?{...part,source:{lineup,position,workflow}}:part;
  });
}

// Preview and execution must resolve exactly the same team, assignments,
// selected fields, model routes and scope. Rebuild inside the writer.
export function resolveTransfer({db,workflows,room},pick,runner){
  const {project:p,call_id:call,position,lineup}=pick;
  const current=room(p,lineup,runner,call);
  const row=selectTeam(current.rows[position-1],pick.stamp);
  requireThat(current.scopeId===pick.scope_id&&current.mode===pick.mode&&current.allowed&&current.configured,
    'Planning permissions or host settings changed. Check the project.',409);
  requireThat(row?.stamp===pick.stamp&&canReceive(row)&&(!row.plan.sequence||pick.method==='ordered'),
    'The next assignment, provider or model changed. Review the next step.',409);
  const parts=collect(db,workflows,pick,current);
  const question=workflowMessage({...row.plan,inputs:parts}).question;
  const stamp=fingerprint([call,position,pick.stamp,pick.method,parts,question]);
  return {current,row,parts,question,stamp};
}

export function deliverTransfer({db,workflows,dispatch},pick,{current,row,parts,question,replaced},runner,token){
  const {project:p,call_id:call,position,lineup,workflow}=pick;
  const plan={...prepared(row.plan),take:parts.map(sourceKey)};
  const save=replaced||parts[0].source?workflows.joinTransfers:workflows.save;
  const next=save(p,{plan,parent:workflow,request:randomUUID(),
    stage:{id:lineup,position,base:row.work?.id??null}},token,replaced?parts:undefined);
  const message=workflowMessage(next.plan);
  requireThat(question===message.question,'The proposed message changed. Review the handoff again.',409);
  dispatch(p,call,position,pick.method,runner,{...row,work:next,plan:next.plan,message},current,token);
  db.prepare("UPDATE lineup_transfer SET state='prepared',generation=generation+1 WHERE call_id=? AND position=?")
    .run(call,position);
  return next.id;
}

export function advanceTransfer(db,write,workflows,room,dispatch,runner){
  const waiting=settled(db);
  if(!waiting)return false;
  try{
    return inLineup(db,write,token=>{
      const pick=settled(db);
      // A pause, cancel or another worker can win the write lock.
      if(pick?.call_id!==waiting.call_id||pick.position!==waiting.position||pick.generation!==waiting.generation)return false;
      const tools={db,workflows,room,dispatch};
      const resolved=resolveTransfer(tools,pick,runner);
      const reserved=db.prepare('UPDATE handoff_review SET stamp=? WHERE call_id=? AND position=? AND stamp IS NULL')
        .run(resolved.stamp,pick.call_id,pick.position).changes;
      if(reserved){
        db.prepare("UPDATE lineup_transfer SET state='held',reason=?,generation=generation+1 WHERE call_id=? AND position=?")
          .run('Review these answers before they go to the next step.',pick.call_id,pick.position);
      }else{
        requireThat(!db.prepare('SELECT 1 FROM handoff_review WHERE call_id=? AND position=?').get(pick.call_id,pick.position),
          'This handoff requires a review.',409);
        deliverTransfer(tools,pick,resolved,runner,token);
      }
      return true;
    });
  }catch(error){
    // The attempted workflow and mission were rolled back together. Don't
    // keep retrying a missing field or a replaced provider in the background.
    const reason=error instanceof StudioError?error.message:'Check the next assignment and provider before continuing.';
    return write(()=>!!db.prepare(`UPDATE lineup_transfer SET state='held',reason=?,generation=generation+1
      WHERE call_id=? AND position=? AND state='waiting' AND generation=?`)
      .run(reason,waiting.call_id,waiting.position,waiting.generation).changes);
  }
}
