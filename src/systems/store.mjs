import {StudioError} from '../studio-fields.mjs';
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
  PRAGMA user_version = 178;
`;
const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id);
const columns='id,system_id,version,previous,workflow,title,reached,created_at';
function check(ok,msg='Check the selected system and project.',status=400){
  if(!ok)throw new StudioError(msg,status);
}
export function projectSystems(db,write,project,workflows){
  function source(p,workflow){
    if(workflow===null)return;
    check(uuid(workflow)&&workflows.open(p,workflow).plan.key==='systems','Choose a crafting and progression workflow.');
  }
  function open(p,id){
    check(uuid(id));
    const row=db.prepare('SELECT '+columns+',rules,moves FROM system_version WHERE project_id=? AND id=?').get(p,id);
    check(row,'Choose a system in this project.',404);
    const {id:latest}=db.prepare('SELECT id FROM system_version WHERE project_id=? AND system_id=? ORDER BY version DESC LIMIT 1').get(p,row.system_id);
    const {rules,moves,...data}=row;
    return {...data,rules:JSON.parse(rules),steps:JSON.parse(moves),latest};
  }
  function history(p,before=null){
    check(before===null||Number.isSafeInteger(before)&&before>0);
    const list=db.prepare(`SELECT rowid AS n,${columns},json_array_length(moves) AS turns
      FROM system_version WHERE project_id=? AND rowid<? ORDER BY rowid DESC LIMIT 25`).all(p,before??Number.MAX_SAFE_INTEGER);
    return {rows:list.slice(0,24),before:list.length>24?list[23].n:null};
  }
  function save(p,data){
    check(data&&typeof data==='object'&&Object.keys(data).length===5&&uuid(data.id)&&(data.previous===null||uuid(data.previous)));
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
        return open(p,id);
      }
      const base=previous===null?null:open(p,previous);
      if(base){
        check(base.workflow===workflow,'Keep the same crew when updating a version.');
        check(base.id===base.latest,'A newer version exists. Save a separate copy to keep both.',409);
      }
      db.prepare('INSERT INTO system_version VALUES(?,?,?,?,?,?,?,?,?,?,?)')
        .run(id,p,base?.system_id??id,(base?.version??0)+1,previous,workflow,rules.title,snapshot,moves,
          Number(met(rules.goal,end)),new Date().toISOString());
      return open(p,id);
    });
  }
  function view(p,id,from){
    const saved=id?open(p,id):null;
    check(!saved||from===null);
    const workflow=saved?saved.workflow:from;
    source(p,workflow);
    const info=workflow?workflows.details(p,workflow):null;
    const crew=info?{id:workflow,brief:info.entry.plan.brief,
      proposals:info.threads.flatMap(thread=>thread.tasks.filter(t=>t.contribution)
        .map(t=>({task:t.id,mission:thread.mission,role:t.specialist,answer:t.answer})))}:null;
    return {saved,crew,history:history(p)};
  }
  function recent(p,id){
    return db.prepare(`SELECT ${columns} FROM system_version WHERE project_id=? AND workflow=? ORDER BY rowid DESC LIMIT 6`).all(p,id);
  }
  return {open,save,history,view,recent};
}
