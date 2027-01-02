import {StudioError} from '../studio-fields.mjs';

// Append-only. The same earlier draft can lead to multiple alternatives.
// Shots store exact version IDs, source milliseconds and optional take and
// decision IDs. Never copy video, review notes or thumbnails here.
export const roughDraftSchema=`
  CREATE TABLE IF NOT EXISTS assembly_draft(
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    number INTEGER NOT NULL CHECK(number>0),
    parent TEXT REFERENCES assembly_draft(id),
    title TEXT NOT NULL,
    format TEXT NOT NULL,
    shots TEXT NOT NULL CHECK(json_valid(shots) AND json_array_length(shots)>0),
    duration_ms INTEGER NOT NULL CHECK(duration_ms>0),
    created_at TEXT NOT NULL,
    UNIQUE(project_id,number)
  ) STRICT;
  PRAGMA user_version=287;
`;
const fields=`SELECT d.id,d.number,d.parent,a.number AS earlier,d.title,d.format,d.duration_ms AS duration,
  d.created_at AS created,json_array_length(d.shots) AS count`;
const source=` FROM assembly_draft d LEFT JOIN assembly_draft a ON a.id=d.parent AND a.project_id=d.project_id
  WHERE d.project_id=?`;
const stale=()=>new StudioError('Open the saved draft in this project before building on it.',409);
const size=24;

export function listDrafts(db,p,before){
  if(typeof before!=='string'||before!==''&&!/^[1-9]\d{0,11}$/u.test(before))
    throw new StudioError('Choose a page of saved drafts.');
  const rows=db.prepare(fields+source+' AND d.number < ? ORDER BY d.number DESC LIMIT ?')
    .all(p,before?Number(before):Number.MAX_SAFE_INTEGER,size+1);
  const more=rows.length>size;
  if(more)rows.pop();
  return {rows,before,more};
}

export function readDraft(db,p,key){
  const saved=db.prepare(fields+',d.shots'+source+' AND d.id=?').get(p,key);
  if(!saved)throw new StudioError('Choose a saved draft in this project.',404);
  return saved;
}

// Called only inside the same write transaction as the final media checks.
export function recordDraft(db,p,id,parent,title,format,shots){
  const json=JSON.stringify(shots);
  const existing=db.prepare('SELECT * FROM assembly_draft WHERE id=?').get(id);
  if(existing){
    if(existing.project_id!==p||existing.title!==title||existing.format!==format||
      existing.parent!==parent||existing.shots!==json)throw stale();
    return {id,number:existing.number};
  }
  if(parent&&!db.prepare('SELECT 1 FROM assembly_draft WHERE id=? AND project_id=?').get(parent,p))throw stale();
  const number=db.prepare('SELECT coalesce(max(number),0)+1 AS n FROM assembly_draft WHERE project_id=?').get(p).n;
  const duration=shots.reduce((sum,[,start,end])=>sum+end-start,0);
  db.prepare(`INSERT INTO assembly_draft(id,project_id,number,parent,title,format,shots,duration_ms,created_at)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(id,p,number,parent,title,format,json,duration,new Date().toISOString());
  return {id,number};
}
