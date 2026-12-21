import { createHash,randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { fromBlender,fromShot } from './prop-source.mjs';
import { settings,compare,verifyChange } from './correction.mjs';

export const changeSchema=`
  CREATE TABLE IF NOT EXISTS layout_change(
    id TEXT PRIMARY KEY, source TEXT NOT NULL REFERENCES place_layout(id), job TEXT NOT NULL CHECK(json_valid(job)),
    created TEXT NOT NULL, expected TEXT NOT NULL, UNIQUE(source,job)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS layout_decision(
    trial TEXT PRIMARY KEY REFERENCES layout_change(id), choice TEXT NOT NULL CHECK(choice IN ('keep','reject')),
    result TEXT UNIQUE REFERENCES place_layout(id), created TEXT NOT NULL,
    CHECK((result IS NULL) = (choice='reject'))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS layout_revert(
    trial TEXT PRIMARY KEY REFERENCES layout_decision(trial), restored TEXT NOT NULL UNIQUE REFERENCES place_layout(id),
    created TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version=142;
`;
const digest=plan=>createHash('sha256').update(JSON.stringify(plan)).digest('hex');
const now=()=>new Date().toISOString();
const stale=()=>new StudioError('This layout changed. Reopen the newer plan and compare again.',409);
export const changeReference=`SELECT v.revision AS version FROM place_layout v JOIN layout_change c ON c.source=v.id
  WHERE v.project_id=? AND c.id=?`;
const lookup=`SELECT c.*,v.revision,v.space,d.choice,d.result,r.restored AS reverted
  FROM layout_change c JOIN place_layout v ON v.id=c.source
  LEFT JOIN layout_decision d ON d.trial=c.id LEFT JOIN layout_revert r ON r.trial=c.id
  WHERE v.project_id=?`;
export function changeBook(db,write,{latest,scope,commit}){
  function history(p,key){
    scope(p,key);
    return db.prepare(lookup+' AND v.space=? ORDER BY c.rowid DESC LIMIT 60').all(p,key)
      .map(({id,revision,choice,reverted,job})=>({id,revision,status:reverted?'reverted':choice||'open',target:JSON.parse(job).target}));
  }
  function open(p,id,key){
    const row=db.prepare(lookup+' AND c.id=?').get(p,id);
    if(!row||key!==undefined&&key!==row.space)throw new StudioError('Choose a comparison from this place.',404);
    const source=latest(p,row.space,row.source),head=latest(p,row.space);
    const job=JSON.parse(row.job),trial=compare(source.plan,job);
    if(digest(trial.next)!==row.expected||digest(source.plan)!==source.sha256)throw stale();
    const {choice,result,reverted,space}=row;
    const revision=result?latest(p,space,result):null;
    if(revision)verifyChange(source.plan,revision.plan,job);
    return {id,source,head,space,choice,result,resultNumber:revision?.revision,reverted,job,...trial};
  }
  function propose(p,key,base,input){
    return write(()=>{
      const source=latest(p,key);
      if(!source||source.id!==base)throw stale();
      let job,trial;
      try{
        if(input?.placement!==undefined)throw new Error('Bring the original prop tag back with one placement.');
        const request=input?.fromBlender!==undefined?fromBlender(source,input):
          input?.move!==undefined?fromShot(source,input):input;
        job=settings(source.plan,request);
        trial=compare(source.plan,job);
      }catch(e){
        throw new StudioError(e instanceof TypeError?'Choose a valid change and view.':e.message);
      }
      const raw=JSON.stringify(job);
      const prior=db.prepare('SELECT id FROM layout_change WHERE source=? AND job=?').get(base,raw);
      if(prior)return prior.id;
      const id=randomUUID();
      db.prepare('INSERT INTO layout_change VALUES(?,?,?,?,?)').run(id,base,raw,now(),digest(trial.next));
      return id;
    });
  }
  function decide(p,key,id,op,checked){
    if(!['keep','reject','revert'].includes(op))throw new StudioError('Choose a comparison action.');
    return write(()=>{
      const trial=open(p,id,key);
      const {source,head,choice,result,reverted,blockers,job,next}=trial;
      if(op!=='reject'&&checked!==true)throw new StudioError('Compare the two views and check the route before deciding.');
      if(op==='revert'){
        if(reverted)return reverted;
        if(!result||head.id!==result)throw stale();
        const restored=commit(p,key,result,source.plan);
        if(restored.sha256!==source.sha256)throw stale();
        db.prepare('INSERT INTO layout_revert VALUES(?,?,?)').run(id,restored.id,now());
        return restored.id;
      }
      if(choice===op)return result;
      if(choice)throw new StudioError('This comparison has a decision already.',409);
      let applied=null;
      if(op==='keep'){
        if(head.id!==source.id)throw stale();
        if(blockers.length)throw new StudioError('Resolve the new route or overlap problem before keeping this change.',409);
        const record=commit(p,key,source.id,next);
        verifyChange(source.plan,record.plan,job);
        applied=record.id;
      }
      db.prepare('INSERT INTO layout_decision VALUES(?,?,?,?)').run(id,op,applied,now());
      return applied;
    });
  }
  return {open,history,propose,decide};
}
