import {StudioError} from '../studio-fields.mjs';
import {readClip,exposures} from './model.mjs';

export const celSchema=`
  CREATE TABLE IF NOT EXISTS cel_version(
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    action_id TEXT NOT NULL, version INTEGER NOT NULL,
    previous TEXT REFERENCES cel_version(id),
    workflow TEXT REFERENCES crew_workflow(id),
    name TEXT NOT NULL, frames INTEGER NOT NULL, fps INTEGER NOT NULL,
    drawing TEXT NOT NULL CHECK(json_valid(drawing)), created_at TEXT NOT NULL,
    UNIQUE(action_id,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS cel_project ON cel_version(project_id);
  CREATE INDEX IF NOT EXISTS cel_workflow ON cel_version(workflow);
  PRAGMA user_version=176;
`;
const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id);
function check(ok,message='Check this action and its project.',status=400){
  if(!ok)throw new StudioError(message,status);
}
const summary='id,action_id,version,previous,workflow,name,frames,fps,created_at';

export function projectCels(db,write,project,workflows){
  function origin(p,from){
    if(from===null)return;
    check(uuid(from)&&workflows.open(p,from).plan.key==='cel','Choose a hand-drawn animation workflow.');
  }
  function page(p,before=null){
    check(before===null||Number.isSafeInteger(before)&&before>0);
    const rows=db.prepare(`SELECT rowid AS sort,${summary} FROM cel_version
      WHERE project_id=? AND rowid<? ORDER BY rowid DESC LIMIT 25`).all(p,before??Number.MAX_SAFE_INTEGER);
    return {rows:rows.slice(0,24),before:rows.length>24?rows[23].sort:null};
  }
  function open(p,id){
    check(uuid(id));
    const row=db.prepare(`SELECT ${summary},drawing FROM cel_version WHERE project_id=? AND id=?`).get(p,id);
    check(row,'This action is not part of the project.',404);
    const {drawing,...head}=row;
    const {id:latest}=db.prepare('SELECT id FROM cel_version WHERE action_id=? ORDER BY version DESC LIMIT 1').get(row.action_id);
    return {...head,clip:JSON.parse(drawing),latest};
  }
  function save(p,body){
    check(body&&typeof body==='object'&&Object.keys(body).length===4&&uuid(body.id)&&
      (body.previous===null||uuid(body.previous)));
    let clip;
    try{clip=readClip(body.clip);}catch(error){throw new StudioError(error.message);}
    const drawing=JSON.stringify(clip);
    const {id,previous,workflow}=body;
    return write(()=>{
      project(p);
      origin(p,workflow);
      const exists=db.prepare('SELECT project_id,previous,workflow,drawing FROM cel_version WHERE id=?').get(id);
      if(exists){
        check(exists.project_id===p&&exists.previous===previous&&exists.workflow===workflow&&exists.drawing===drawing,
          'This save was already used. Save a separate action.',409);
        return open(p,id);
      }
      const parent=previous===null?null:open(p,previous);
      if(parent){
        check(parent.workflow===workflow,'Keep the same crew or save a separate action.');
        check(parent.latest===previous,'A newer version is available. Save a separate action to keep both.',409);
      }
      db.prepare('INSERT INTO cel_version VALUES(?,?,?,?,?,?,?,?,?,?,?)')
        .run(id,p,parent?.action_id??id,(parent?.version??0)+1,previous,workflow,clip.name,
          exposures(clip).frames,clip.fps,drawing,new Date().toISOString());
      return open(p,id);
    });
  }
  function view(p,id,from){
    const saved=id?open(p,id):null;
    check(!saved||from===null||saved.workflow===from);
    const workflow=saved?saved.workflow:from;
    origin(p,workflow);
    const info=workflow?workflows.details(p,workflow):null;
    const crew=info?{id:workflow,title:info.entry.plan.title,brief:info.entry.plan.brief,timing:info.entry.plan.timing,
      suggestions:info.threads.flatMap(t=>t.tasks.filter(r=>r.contribution?.shape==='animation').map(r=>({
        mission:t.mission,task:r.id,...r.contribution.fields
      })))}:null;
    return {saved,history:page(p),crew};
  }
  return {open,page,save,view};
}
