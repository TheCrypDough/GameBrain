import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {readLook} from './profiles.mjs';

export const lookSchema=`
  CREATE TABLE IF NOT EXISTS project_look (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    version INTEGER NOT NULL, source_id TEXT REFERENCES project_look(id),
    definition TEXT NOT NULL CHECK(json_valid(definition)), created_at TEXT NOT NULL,
    UNIQUE(project_id,version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS project_look_choice (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    look_id TEXT REFERENCES project_look(id), created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS look_choices ON project_look_choice(project_id);
  PRAGMA user_version = 172;
`;

function check(ok,message='Check the visual direction.',status=400){
  if(!ok)throw new StudioError(message,status);
}
function fields(value,names){
  check(value && typeof value==='object' && !Array.isArray(value) &&
    names.length===Object.keys(value).length && names.every(k=>Object.hasOwn(value,k)));
}
export function projectLooks(db,write,project){
  function open(p,id){
    check(typeof id==='string');
    const row=db.prepare('SELECT * FROM project_look WHERE project_id=? AND id=?').get(p,id);
    check(row,'This look is not part of this project.',404);
    return {id,version:row.version,source:row.source_id,created:row.created_at,look:JSON.parse(row.definition)};
  }
  function decision(p){
    return db.prepare('SELECT id,look_id FROM project_look_choice WHERE project_id=? ORDER BY rowid DESC LIMIT 1').get(p);
  }
  function current(p){
    const id=decision(p)?.look_id;
    return id?open(p,id):null;
  }
  function page(p,before=null){
    check(before===null || Number.isSafeInteger(before) && before>0);
    const rows=db.prepare(`SELECT id,version,json_extract(definition,'$.name') AS name
      FROM project_look WHERE project_id=? AND version<? ORDER BY version DESC LIMIT 25`)
      .all(p,before??Number.MAX_SAFE_INTEGER);
    const last=rows.at(-1)?.version;
    return {rows,before:last>1?last:null};
  }
  function save(p,body){
    return write(()=>{
      project(p);
      const create=body?.action==='save'||body?.action==='adopt';
      fields(body,create?['action','base','source','look']:['action','base','source']);
      check(create || body.action==='choose');
      const use=body.action!=='save';
      check(body.base===(decision(p)?.id??null),'Another device changed the project look. Save your recipe locally and reopen the latest choice.',409);
      const source=body.source===null?null:open(p,body.source);
      let selected=source;
      if(create){
        const look=readLook(body.look,check);
        const version=db.prepare('SELECT COALESCE(MAX(version),0)+1 AS n FROM project_look WHERE project_id=?').get(p).n;
        const id=randomUUID();
        db.prepare('INSERT INTO project_look VALUES (?,?,?,?,?,?)')
          .run(id,p,version,body.source,JSON.stringify(look),new Date().toISOString());
        selected=open(p,id);
      }
      if(use){
        db.prepare('INSERT INTO project_look_choice VALUES (?,?,?,?)')
          .run(randomUUID(),p,selected?.id??null,new Date().toISOString());
      }
      return {selected,active:current(p),base:decision(p)?.id??null,history:page(p)};
    });
  }
  return {current,open,save,page,
    view(p,id){
      project(p);
      const active=current(p);
      return {active,selected:id?open(p,id):active,base:decision(p)?.id??null,history:page(p)};
    }};
}
