import { createHash } from 'node:crypto';
import { required, StudioError } from '../studio-fields.mjs';
import { readMove } from './path.mjs';
import { checkedFrame } from './review.mjs';

export const moveSchema=`
  CREATE TABLE IF NOT EXISTS camera_move (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    family TEXT NOT NULL REFERENCES camera_move(id),
    parent TEXT REFERENCES camera_move(id),
    version INTEGER NOT NULL CHECK(version>=1),
    title TEXT NOT NULL,
    notes TEXT NOT NULL,
    spec TEXT NOT NULL CHECK(json_valid(spec)),
    stamp TEXT NOT NULL,
    created TEXT NOT NULL,
    UNIQUE(family, version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS camera_history ON camera_move(project_id, family, version);
  CREATE TABLE IF NOT EXISTS camera_shelf (
    move TEXT PRIMARY KEY REFERENCES camera_move(id), label TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS camera_output (
    move TEXT NOT NULL REFERENCES camera_move(id),
    kind TEXT NOT NULL CHECK(kind IN ('guide','scene')),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    PRIMARY KEY(move,kind)
  ) STRICT;
  PRAGMA user_version = 113;
`;
export const cameraDiscussionSchema=`
  CREATE TABLE IF NOT EXISTS camera_discussion (
    brief_id TEXT UNIQUE REFERENCES project_brief(id),
    mission_id TEXT UNIQUE REFERENCES mission(id),
    move TEXT NOT NULL REFERENCES camera_move(id),
    frame INTEGER NOT NULL CHECK(frame BETWEEN 0 AND 719),
    CHECK((brief_id IS NULL) <> (mission_id IS NULL))
  ) STRICT;
  PRAGMA user_version = 114;
`;
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u;
const changed=()=>new StudioError('A newer camera move exists. Review the latest version or save a copy.',409);
const missing=()=>new StudioError('This camera move is unavailable.',404);
const checked=spec=>{
  try {return readMove(spec)}
  catch(error){throw new StudioError(error instanceof TypeError?'Check the camera keys.':error.message)}
};
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const summary='c.id,c.family,c.version,c.title,c.created,s.label';
function savedMove(db,projectId,id) {
  const row=db.prepare(`SELECT ${summary}, c.parent, c.notes, c.spec, c.stamp FROM camera_move c
    LEFT JOIN camera_shelf s ON s.move=c.id WHERE project_id=? AND c.id=?`).get(projectId,id);
  if(!row) throw missing();
  const spec=checked(JSON.parse(row.spec));
  if(hash(spec)!==row.stamp) throw new StudioError('The saved camera move failed its integrity check.',409);
  return {...row,spec};
}

// The private link belongs to the discussion. It never enters the model input.
export function attachCamera(db,projectId,anchor,{brief=null,mission=null},created=true) {
  if(!created) {
    const saved=db.prepare('SELECT move,frame FROM camera_discussion WHERE brief_id=?').get(brief);
    if(saved?.move!==anchor?.move||saved?.frame!==anchor?.frame)
      throw new StudioError('Start a new note for another camera frame.',409);
    return;
  }
  if(!anchor) return;
  const take=savedMove(db,projectId,anchor.move);
  const frame=checkedFrame(anchor.frame,take.spec);
  db.prepare('INSERT INTO camera_discussion VALUES (?,?,?,?)').run(brief,mission,take.id,frame);
}

export function cameraLibrary(db,write,project,saveVersion,pinVersion) {
  const get=(projectId,id)=>savedMove(db,projectId,id);
  function insert(projectId,{id,parent=null,title,notes='',spec}) {
    project(projectId);
    if(typeof id!=='string'||!uuid.test(id)||parent!==null&&(typeof parent!=='string'||!uuid.test(parent)))
      throw new StudioError('Reopen the camera move and try again.');
    title=required(title,'Camera move title',72);
    if(typeof notes!=='string'||notes.length>480||/[\0-\x08\x0b\x0c\x0e-\x1f]/u.test(title+notes))
      throw new StudioError('Use plain text for the title and up to 480 characters for your notes.');
    notes=notes.trim();
    const data=checked(spec),stamp=hash(data);
    if(db.prepare('SELECT id FROM camera_move WHERE id=?').get(id)) {
      const existing=get(projectId,id);
      if(existing.parent===parent&&existing.stamp===stamp&&existing.title===title&&existing.notes===notes) return existing;
      throw changed();
    }
    const previous=parent&&get(projectId,parent);
    if(previous&&db.prepare('SELECT id FROM camera_move WHERE family=? AND version>?').get(previous.family,previous.version))
      throw changed();
    db.prepare('INSERT INTO camera_move VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(id,projectId,previous?.family??id,parent,(previous?.version??0)+1,title,notes,
        JSON.stringify(data),stamp,new Date().toISOString());
    return get(projectId,id);
  }
  function outputs(projectId,id) {
    get(projectId,id);
    return db.prepare(`SELECT o.kind,v.id,v.asset_id,v.filename,v.sha256,v.size,v.tool,p.version_id IS NOT NULL AS pinned
      FROM camera_output o JOIN library_version v ON v.id=o.version_id
      LEFT JOIN project_library_version p ON p.project_id=? AND p.version_id=v.id WHERE o.move=? ORDER BY o.kind`)
      .all(projectId,id);
  }
  return {
    get,outputs,
    pin(projectId,id,stamp,files,existing) {
      return write(()=>{
        const take=get(projectId,id);
        const prior=outputs(projectId,id);
        if(take.stamp!==stamp||prior.length!==existing.length||prior.some(row=>!existing.includes(row.id))) throw changed();
        const saved=[];
        for(const file of files) {
          const scene=file.kind==='model';
          const kind=scene?'scene':'guide';
          if(file.kind!=='model'&&file.kind!=='video'||prior.some(r=>r.kind===kind)) throw changed();
          const output=saveVersion(null,{
            title:take.title+(scene?' · Blender scene':' · Silent camera guide'),
            label:'v'+take.version+' · '+take.spec.frames+' frames · '+take.spec.fps+' fps',
            credit:'GameBrain · Camera moves',rights:'Original Studio blocking geometry and camera rehearsal.',
            tool:scene?'Blender '+file.blender:'GameBrain · FFmpeg'
          },file);
          db.prepare('INSERT INTO camera_output VALUES (?,?,?)').run(id,kind,output.versionId);
          saved.push(output);
        }
        for(const row of prior)pinVersion(projectId,row.id);
        for(const row of saved)pinVersion(projectId,row.versionId);
        return saved;
      });
    },
    save:(projectId,draft)=>write(()=>insert(projectId,draft)),
    list(projectId) {
      project(projectId);
      return db.prepare(`SELECT ${summary} FROM camera_move c LEFT JOIN camera_shelf s ON s.move=c.id
        WHERE c.project_id=? AND NOT EXISTS(SELECT 1 FROM camera_move later
          WHERE later.family=c.family AND later.version>c.version) ORDER BY c.rowid DESC`).all(projectId);
    },
    history(projectId,id) {
      const {family}=get(projectId,id);
      return db.prepare(`SELECT ${summary} FROM camera_move c LEFT JOIN camera_shelf s ON s.move=c.id
        WHERE c.project_id=? AND c.family=? ORDER BY c.version DESC`).all(projectId,family);
    },
    share(projectId,id,label) {
      return write(()=>{
        get(projectId,id);
        if(label===null) db.prepare('DELETE FROM camera_shelf WHERE move=?').run(id);
        else db.prepare('INSERT INTO camera_shelf VALUES (?,?) ON CONFLICT(move) DO UPDATE SET label=excluded.label')
          .run(id,required(label,'Reusable move name',72));
      });
    },
    shelf() {
      return db.prepare(`SELECT s.move,s.label, json_extract(c.spec,'$.fps') AS fps,
        json_extract(c.spec,'$.frames') AS frames FROM camera_shelf s
        JOIN camera_move c ON c.id=s.move ORDER BY s.rowid DESC`).all();
    },
    reuse(projectId,source,id) {
      return write(()=>{
        const shared=db.prepare('SELECT c.project_id,s.label FROM camera_shelf s JOIN camera_move c ON c.id=s.move WHERE s.move=?').get(source);
        if(!shared) throw missing();
        const {spec}=get(shared.project_id,source);
        return insert(projectId,{id,title:shared.label,spec:{...spec,place:'harbour',actor:'mark'}});
      });
    }
  };
}
