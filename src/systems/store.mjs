import {StudioError} from '../studio-fields.mjs';
import {playable} from './assembly.mjs';
import {readRules,replay,met} from './rules.mjs';

export const systemSchema=`
  CREATE TABLE IF NOT EXISTS system_version(
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    system_id TEXT NOT NULL, version INTEGER NOT NULL, previous TEXT REFERENCES system_version(id),
    workflow TEXT REFERENCES crew_workflow(id), title TEXT NOT NULL,
    rules TEXT NOT NULL CHECK(json_valid(rules)), moves TEXT NOT NULL CHECK(json_valid(moves)),
    reached INTEGER NOT NULL, created_at TEXT NOT NULL,
    UNIQUE(system_id,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS systems_by_project ON system_version(project_id);
  CREATE INDEX IF NOT EXISTS systems_by_workflow ON system_version(workflow);
  CREATE TABLE IF NOT EXISTS system_origin(
    version_id TEXT PRIMARY KEY REFERENCES system_version(id),
    stamp TEXT NOT NULL, proposal TEXT NOT NULL CHECK(json_valid(proposal))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS system_origins_by_stamp ON system_origin(stamp);
  CREATE TABLE IF NOT EXISTS system_build(
    version_id TEXT PRIMARY KEY REFERENCES system_version(id),
    revision_id TEXT UNIQUE NOT NULL REFERENCES revision(id)
  ) STRICT;
  PRAGMA user_version = 180;
`;
const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id);
const columns='id,system_id,version,previous,workflow,title,reached,created_at';
function check(ok,msg='Check the selected system and project.',status=400){
  if(!ok)throw new StudioError(msg,status);
}
export function projectSystems(db,write,project,workflows,insertRevision){
  function source(p,workflow){
    if(workflow===null)return;
    check(uuid(workflow)&&workflows.open(p,workflow).plan.key==='systems','Choose a crafting and progression workflow.');
  }
  function original(p,workflow,stamp){
    if(!stamp)return null;
    check(workflow,'Select a crew to use a proposal.');
    const prior=db.prepare(`SELECT o.proposal FROM system_origin o JOIN system_version v ON o.version_id=v.id
      WHERE v.project_id=? AND v.workflow=? AND o.stamp=? LIMIT 1`).get(p,workflow,stamp);
    if(prior)return JSON.parse(prior.proposal);
    const match=playable(workflows.details(p,workflow).threads).find(r=>r.stamp===stamp);
    check(match,'This proposal is no longer among the recent crew runs. Reopen the workflow or save without the credit.',409);
    return match;
  }
  function open(p,id){
    check(uuid(id));
    const row=db.prepare('SELECT '+columns+',rules,moves FROM system_version WHERE project_id=? AND id=?').get(p,id);
    check(row,'Choose a system in this project.',404);
    const {id:latest}=db.prepare('SELECT id FROM system_version WHERE project_id=? AND system_id=? ORDER BY version DESC LIMIT 1').get(p,row.system_id);
    const {rules,moves,...data}=row;
    const credit=db.prepare('SELECT proposal FROM system_origin WHERE version_id=?').get(id);
    const origin=credit?JSON.parse(credit.proposal):null;
    return {...data,rules:JSON.parse(rules),steps:JSON.parse(moves),latest,origin};
  }
  function history(p,before=null){
    check(before===null||Number.isSafeInteger(before)&&before>0);
    const list=db.prepare(`SELECT rowid AS n,${columns},json_array_length(moves) AS turns
      FROM system_version WHERE project_id=? AND rowid<? ORDER BY rowid DESC LIMIT 25`).all(p,before??Number.MAX_SAFE_INTEGER);
    return {rows:list.slice(0,24),before:list.length>24?list[23].n:null};
  }
  function save(p,data){
    check(data&&typeof data==='object'&&uuid(data.id)&&(data.previous===null||uuid(data.previous)));
    const fields=['id','previous','workflow','rules','steps'];
    if(Object.hasOwn(data,'stamp'))fields.push('stamp');
    check(Object.keys(data).length===fields.length&&fields.every(k=>Object.hasOwn(data,k)));
    const stamp=data.stamp??null;
    check(stamp===null||typeof stamp==='string'&&/^[a-f0-9]{64}$/u.test(stamp));
    const {id,previous,workflow,steps}=data;
    let rules,end;
    try{
      rules=readRules(data.rules);
      end=replay(rules,steps).at(-1);
    }catch(error){throw new StudioError(error.message);}
    const snapshot=JSON.stringify(rules),moves=JSON.stringify(steps);
    return write(()=>{
      project(p);
      source(p,workflow);
      const prior=db.prepare('SELECT project_id,previous,workflow,rules,moves FROM system_version WHERE id=?').get(id);
      if(prior){
        check(prior.project_id===p&&prior.previous===previous&&prior.workflow===workflow&&prior.rules===snapshot&&prior.moves===moves,
          'This version was already saved with different rules. Reopen the last save before editing.',409);
        const saved=open(p,id);
        check((saved.origin?.stamp??null)===stamp,'That save belongs to another crew proposal.',409);
        return saved;
      }
      const base=previous===null?null:open(p,previous);
      if(base){
        check((base.origin?.stamp??null)===stamp,'Keep the original proposal when updating a version.');
        check(base.workflow===workflow,'Keep the same crew when updating a version.');
        check(base.id===base.latest,'A newer version exists. Save a separate copy to keep both.',409);
      }
      const origin=original(p,workflow,stamp);
      db.prepare('INSERT INTO system_version VALUES(?,?,?,?,?,?,?,?,?,?,?)')
        .run(id,p,base?.system_id??id,(base?.version??0)+1,previous,workflow,rules.title,snapshot,moves,
          Number(met(rules.goal,end)),new Date().toISOString());
      if(origin)db.prepare('INSERT INTO system_origin VALUES(?,?,?)').run(id,stamp,JSON.stringify(origin));
      return open(p,id);
    });
  }
  function view(p,id,from){
    const saved=id?open(p,id):null;
    check(!saved||from===null);
    const workflow=saved?saved.workflow:from;
    source(p,workflow);
    const info=workflow?workflows.details(p,workflow):null;
    const crew=info?{id:workflow,brief:info.entry.plan.brief,playable:playable(info.threads),
      proposals:info.threads.flatMap(thread=>thread.tasks.filter(t=>t.contribution)
        .map(t=>({task:t.id,mission:thread.mission,role:t.specialist,answer:t.answer})))}:null;
    return {saved,crew,history:history(p),built:saved?built(p,id):null};
  }
  function recent(p,id){
    return db.prepare(`SELECT ${columns} FROM system_version WHERE project_id=? AND workflow=? ORDER BY rowid DESC LIMIT 6`).all(p,id);
  }
  function built(p,id){
    return db.prepare(`SELECT b.revision_id FROM system_build b
      JOIN system_version s ON s.id=b.version_id JOIN revision r ON r.id=b.revision_id
      WHERE s.project_id=? AND r.project_id=s.project_id AND b.version_id=?`).get(p,id)?.revision_id??null;
  }
  function build(p,id,label,files){
    return write(()=>{
      const saved=open(p,id);
      check(!built(p,id),'This version has a build. Reopen it from Build game.',409);
      const notes='Systems lab · '+saved.title+' · v'+saved.version+'. Starts at turn zero. Test the route and inventory limits before release.';
      const revision=insertRevision(p,{label,destination:'browser',notes},null,null,files);
      db.prepare('INSERT INTO system_build VALUES(?,?)').run(id,revision);
      return revision;
    });
  }
  return {open,save,history,view,recent,built,build};
}
