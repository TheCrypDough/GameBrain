import { createHash,randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { fit } from '../survey/frame.mjs';
import { layout } from './plan.mjs';
import { changeBook } from './changes.mjs';
import { markBook } from './mark-store.mjs';

export const layoutSchema=`
  CREATE TABLE IF NOT EXISTS place_layout(
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    space TEXT NOT NULL, revision INTEGER NOT NULL,
    created TEXT NOT NULL, record TEXT NOT NULL CHECK(json_valid(record)),
    sha256 TEXT NOT NULL,
    UNIQUE(project_id,space,revision)
  ) STRICT;
  PRAGMA user_version=141;
`;

function parse(raw){
  try{return layout(JSON.parse(raw));}
  catch(error){
    if(error instanceof SyntaxError||error instanceof TypeError)
      throw new StudioError('Open a complete room plan.');
    throw new StudioError(error.message);
  }
}
export function layoutBook(db,write,project,open,pictures,reconstruction){
  function scope(p,key){
    if(key==='design'){project(p);return null;}
    return open(p,key);
  }
  function sources(p,key){
    return key==='design'?[]:pictures(p,key).filter(row=>row.pinned);
  }
  function latest(p,key,id){
    scope(p,key);
    const row=db.prepare(`SELECT * FROM place_layout WHERE project_id=? AND space=? ${id?'AND id=?':''}
      ORDER BY revision DESC LIMIT 1`).get(p,key,...(id?[id]:[]));
    if(!row){
      if(id)throw new StudioError('Open a saved plan in this place.',404);
      return null;
    }
    return {id:row.id,revision:row.revision,created:row.created,sha256:row.sha256,plan:parse(row.record)};
  }
  function history(p,key){
    scope(p,key);
    return db.prepare(`SELECT id,revision,created,json_extract(record,'$.name') AS name
      FROM place_layout WHERE project_id=? AND space=? ORDER BY revision DESC LIMIT 100`).all(p,key);
  }
  function commit(p,key,parent,plan){
    const record=JSON.stringify(plan);
    const sha256=createHash('sha256').update(record).digest('hex');
    const before=latest(p,key);
    if(plan.sheet&&!sources(p,key).some(row=>row.version===plan.sheet.pin))
      throw new StudioError('Pin the original plan in this place again, or remove the tracing image.',409);
    if(plan.anchor){
      const record=reconstruction.get(p,key,plan.anchor.capture);
      try{fit(record,plan.anchor);}
      catch(e){throw new StudioError(e.message,409);}
    }
    if(before?.sha256===sha256)return before;
    if((before?.id??'')!==parent)
      throw new StudioError('A newer version is saved. Download your plan before reopening.',409);
    const id=randomUUID(),revision=(before?.revision??0)+1,created=new Date().toISOString();
    db.prepare('INSERT INTO place_layout VALUES(?,?,?,?,?,?,?)').run(id,p,key,revision,created,record,sha256);
    return {id,revision,created,sha256,plan};
  }
  function save(p,key,parent,raw){
    const plan=parse(raw);
    return write(()=>commit(p,key,parent,plan));
  }
  const changes=changeBook(db,write,{latest,scope,commit});
  return {latest,history,sources,save,scope,changes,marks:markBook(db,write,changes)};
}
