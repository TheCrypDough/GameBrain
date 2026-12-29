import {StudioError,required} from '../studio-fields.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {sourceKey} from './handoff.mjs';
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
  function confirmation(pick){
    const last=db.prepare('SELECT id FROM handoff_decision WHERE review=? ORDER BY rowid DESC LIMIT 1').get(pick.review_id);
    return fingerprint([pick.sealed,last?.id]);
  }
  function current(pick,runner){
    check(pick.state==='held'&&pick.sealed,stale,409);
    const resolved=resolveTransfer(tools,pick,runner);
    check(resolved.stamp===pick.sealed,stale,409);
    return resolved;
  }
  function view(p,id,runner){
    const pick=lookup(p,id);
    const {current:desk,row,parts,question}=current(pick,runner);
    const stamp=confirmation(pick);
    const prior=db.prepare(`SELECT w.id,w.version,w.definition->>'$.title' AS title FROM handoff_decision d
      JOIN crew_workflow w ON w.id=d.workflow WHERE d.review=? AND d.action='revise' AND w.project_id=?
      ORDER BY d.rowid DESC LIMIT 10`).all(id,p);
    const messages=new Map();
    const fields=JSON.parse(pick.outputs).map(({step,role},i)=>{
      const position=step??pick.upstream;
      const workflow=desk.rows[position-1].work.id;
      if(!messages.has(workflow))messages.set(workflow,workflows.open(p,workflow).plan.brief);
      return {position,workflow,role,part:parts[i],brief:messages.get(workflow)};
    });
    return {id,stamp,lineup:pick.lineup,position:pick.position,title:row.title,brief:row.plan.brief,question,fields,
      mode:pick.mode,method:pick.method,people:[...(pick.method==='ordered'?[row.lead]:[]),...row.crew],
      prior,limit:briefLimit};
  }
  function decide(p,body,runner){
    const {kind,action,review,request,stamp,index,ask}=body??{};
    const revision=action==='revise';
    const names=['kind','action','review','request','stamp',...(revision?['index','ask']:[])];
    check(kind==='review-handoff'&&Object.keys(body).length===names.length&&names.every(key=>Object.hasOwn(body,key))&&
      (action==='release'||revision)&&uuid(request)&&uuid(review)&&typeof stamp==='string'&&/^[a-f0-9]{64}$/u.test(stamp));
    if(revision)check(Number.isInteger(index)&&index>=0&&index<6);
    const question=revision?required(ask,'Revision request',briefLimit):null;
    const signature=fingerprint([review,action,stamp,index,question]);
    return inLineup(db,write,token=>{
      const pick=lookup(p,review);
      const receipt=id=>({id,review,request,action,lineup:pick.lineup});
      const old=db.prepare('SELECT * FROM handoff_decision WHERE id=?').get(request);
      if(old){
        check(old.review===review&&old.signature===signature,stale,409);
        return receipt(old.workflow);
      }
      const resolved=current(pick,runner);
      check(confirmation(pick)===stamp,stale,409);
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
  return {view,decide,origin};
}
