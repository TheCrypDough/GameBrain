import {StudioError,required} from '../studio-fields.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {sourceKey,sourceParts} from './handoff.mjs';
import {workflowMessage} from './store.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {inLineup} from './lineup-transaction.mjs';
import {resolveTransfer,deliverTransfer} from './transfers.mjs';
import {briefLimit} from './suggest.mjs';

export const handoffReviewSchema=`
  CREATE TABLE IF NOT EXISTS handoff_review (
    id TEXT PRIMARY KEY,call_id TEXT NOT NULL,position INTEGER NOT NULL,stamp TEXT,
    UNIQUE(call_id,position),FOREIGN KEY(call_id,position) REFERENCES lineup_transfer(call_id,position)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS handoff_decision (
    id TEXT PRIMARY KEY,review TEXT NOT NULL REFERENCES handoff_review(id),signature TEXT NOT NULL,
    action TEXT NOT NULL CHECK(action IN ('release','revise')),workflow TEXT NOT NULL REFERENCES crew_workflow(id),
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS review_requests ON handoff_decision(review);
  CREATE UNIQUE INDEX IF NOT EXISTS handoff_from_work ON handoff_decision(workflow);
  PRAGMA user_version=230;
`;

const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(v);
function check(value,message='Check the handoff details.',status=400){
  if(!value)throw new StudioError(message,status);
}
const stale='This handoff changed. Reopen it in the Producer room.';

export function handoffReviews(tools){
  const {db,write,workflows}=tools;
  const row=db.prepare(`SELECT review.id AS review_id,review.stamp AS sealed,t.*,c.project_id AS project,c.mode,
      lm.workflow,lm.mission,m.scope_id FROM handoff_review review
    JOIN lineup_transfer t ON t.call_id=review.call_id AND t.position=review.position
    JOIN lineup_call c ON c.id=t.call_id AND c.lineup=t.lineup
    JOIN lineup_mission lm ON lm.call_id=t.call_id AND lm.position=t.upstream
    JOIN mission m ON m.id=lm.mission AND m.project_id=c.project_id
    WHERE c.project_id=? AND review.id=?`);
  function lookup(p,id){
    check(uuid(id));
    const pick=row.get(p,id);
    check(pick,'Choose a handoff in this project.',404);
    return pick;
  }
  const linked=db.prepare(`SELECT 1 FROM creative_discussion d JOIN mission m
    ON m.id=d.mission_id AND m.project_id=d.project_id WHERE d.project_id=? AND d.mission_id=? AND
    m.scope_id=? AND d.subject=? AND replace(m.goal,char(13)||char(10),char(10))=?`);
  // A request can be opened, edited in Canvas or sent more than once.
  // Only the latest discussion of the unchanged assignment can supply
  // new material. An inherited proposal is never a reply to the request.
  function returns(pick,resolved){
    const {project:p,review_id:id}=pick;
    const incoming=JSON.parse(pick.outputs);
    const prior=db.prepare(`SELECT w.id,w.version,w.definition->>'$.title' AS title FROM handoff_decision d
      JOIN crew_workflow w ON w.id=d.workflow WHERE d.review=? AND d.action='revise' AND w.project_id=?
      ORDER BY d.rowid DESC LIMIT 10`).all(id,p);
    const options=resolved.parts.map(()=>[]);
    for(const request of prior){
      const {entry,threads}=workflows.details(p,request.id);
      const {plan}=entry;
      if(entry.revised||entry.latest?.state==='changes'||plan.key!=='solo'||plan.inputs?.length!==1)continue;
      const index=resolved.parts.findIndex(part=>!part.fixed&&sourceKey(part)===sourceKey(plan.inputs[0]));
      if(index<0)continue;
      const {step,role}=incoming[index];
      const position=step??pick.upstream;
      const original=resolved.current.rows[position-1].work.id;
      const thread=threads[0];
      if(entry.parent!==original||!thread?.mission||thread.tasks.length!==1||thread.tasks[0].role!==role||
        !linked.get(p,thread.mission,pick.scope_id,'workflow.'+request.id,workflowMessage(plan).question))continue;
      const fields=sourceParts({entry:{plan:{}},threads:[thread]}).filter(part=>!part.fixed);
      if(!fields.length)continue;
      request.index=index;
      const replaces={review:id,position,original,ref:sourceKey(plan.inputs[0]),workflow:request.id,version:request.version};
      for(const part of fields)options[index].push({...part,replaces});
    }
    const stamp=fingerprint([pick.sealed,prior[0]?.id,options]);
    return {prior,stamp,options};
  }
  function selection(resolved,{stamp,options},picks){
    check(Array.isArray(picks)&&picks.length>0&&picks.length<=resolved.parts.length);
    const parts=[...resolved.parts];
    let previous=-1;
    for(const pair of picks){
      check(Array.isArray(pair)&&pair.length===2);
      const [i,key]=pair;
      check(Number.isInteger(i)&&i>previous&&i<parts.length&&typeof key==='string');
      const replacement=options[i].find(part=>sourceKey(part)===key);
      check(replacement,stale,409);
      parts[i]=replacement;
      previous=i;
    }
    const question=workflowMessage({...resolved.row.plan,inputs:parts}).question;
    check(question.length<=specialistMessageLimit,'Choose a shorter reply to fit the team request.');
    return {parts,question,proof:fingerprint([stamp,picks,question])};
  }
  function preview(p,body,runner){
    const {kind,review,stamp,picks}=body??{};
    check(kind==='preview-handoff'&&Object.keys(body).length===4);
    const pick=lookup(p,review);
    const resolved=current(pick,runner);
    const available=returns(pick,resolved);
    check(available.stamp===stamp,stale,409);
    const {question,proof}=selection(resolved,available,picks);
    return {review,stamp,question,proof};
  }
  function current(pick,runner){
    check(pick.state==='held'&&pick.sealed,stale,409);
    const resolved=resolveTransfer(tools,pick,runner);
    check(resolved.stamp===pick.sealed,stale,409);
    return resolved;
  }
  function view(p,id,runner){
    const pick=lookup(p,id);
    const resolved=current(pick,runner);
    const {current:desk,row,parts,question}=resolved;
    const {prior,stamp,options}=returns(pick,resolved);
    const messages=new Map();
    const fields=JSON.parse(pick.outputs).map(({step,role},i)=>{
      const position=step??pick.upstream;
      const workflow=desk.rows[position-1].work.id;
      if(!messages.has(workflow))messages.set(workflow,workflows.open(p,workflow).plan.brief);
      return {position,workflow,role,part:parts[i],options:options[i],brief:messages.get(workflow)};
    });
    return {id,stamp,lineup:pick.lineup,position:pick.position,title:row.title,brief:row.plan.brief,question,fields,
      mode:pick.mode,method:pick.method,people:[...(pick.method==='ordered'?[row.lead]:[]),...row.crew],
      prior,limit:briefLimit};
  }
  function decide(p,body,runner){
    const {kind,action,review,request,stamp,index,ask}=body??{};
    const revision=action==='revise';
    const replacing=!revision&&Object.hasOwn(body??{},'picks');
    const names=['kind','action','review','request','stamp',...(revision?['index','ask']:replacing?['picks','proof']:[])];
    check(kind==='review-handoff'&&Object.keys(body).length===names.length&&names.every(key=>Object.hasOwn(body,key))&&
      (action==='release'||revision)&&uuid(request)&&uuid(review)&&typeof stamp==='string'&&/^[a-f0-9]{64}$/u.test(stamp));
    if(revision)check(Number.isInteger(index)&&index>=0&&index<6);
    const question=revision?required(ask,'Revision request',briefLimit):null;
    if(replacing)check(typeof body.proof==='string'&&/^[a-f0-9]{64}$/u.test(body.proof));
    const signature=fingerprint([review,action,stamp,index,question,...(replacing?[body.picks,body.proof]:[])]);
    return inLineup(db,write,token=>{
      const pick=lookup(p,review);
      const receipt=id=>({id,review,request,action,lineup:pick.lineup});
      const old=db.prepare('SELECT * FROM handoff_decision WHERE id=?').get(request);
      if(old){
        check(old.review===review&&old.signature===signature,stale,409);
        return receipt(old.workflow);
      }
      const resolved=current(pick,runner);
      const available=returns(pick,resolved);
      check(available.stamp===stamp,stale,409);
      if(replacing){
        const {parts,question,proof}=selection(resolved,available,body.picks);
        check(proof===body.proof,stale,409);
        Object.assign(resolved,{parts,question,replaced:true});
      }
      let id;
      if(revision){
        const part=resolved.parts[index];
        check(part&&!part.fixed,'Choose one proposed field.');
        const {step,role}=JSON.parse(pick.outputs)[index];
        const parent=resolved.current.rows[(step??pick.upstream)-1].work.id;
        const plan={key:'solo',role,brief:question,take:[sourceKey(part)]};
        const collision=db.prepare('SELECT id FROM crew_workflow WHERE request=? AND project_id=?').get(request,p);
        check(!collision,stale,409);
        id=workflows.save(p,{request,parent,plan},token).id;
      }else{
        id=deliverTransfer(tools,pick,resolved,runner,token);
      }
      db.prepare('INSERT INTO handoff_decision VALUES(?,?,?,?,?,?)')
        .run(request,review,signature,action,id,new Date().toISOString());
      return receipt(id);
    });
  }
  function origin(p,id){
    return db.prepare(`SELECT r.id,t.lineup,t.position,t.state FROM handoff_decision d
      JOIN handoff_review r ON r.id=d.review
      JOIN lineup_transfer t ON t.call_id=r.call_id AND t.position=r.position
      JOIN lineup_call c ON c.id=t.call_id WHERE d.action='revise' AND d.workflow=? AND c.project_id=?`).get(id,p);
  }
  return {view,preview,decide,origin};
}
