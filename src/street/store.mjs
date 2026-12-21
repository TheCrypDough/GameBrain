import { createHash } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { street, layout, changes, checkStreet } from './plan.mjs';

export const streetSchema=`
  CREATE TABLE IF NOT EXISTS street_set (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    parent TEXT REFERENCES street_set(id), source TEXT REFERENCES street_set(id),
    version INTEGER NOT NULL, created TEXT NOT NULL, recipe TEXT NOT NULL CHECK(json_valid(recipe)),
    digest TEXT NOT NULL, UNIQUE(project_id,version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS street_build (
    street TEXT PRIMARY KEY REFERENCES street_set(id), revision TEXT UNIQUE NOT NULL REFERENCES revision(id)
  ) STRICT;
  PRAGMA user_version=132;
`;

const identifier=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const conflict=()=>new StudioError('The street changed. Reopen the version you want to use.',409);
const recipeHash=(projectId,id,recipe)=>createHash('sha256').update(JSON.stringify([projectId,id,recipe])).digest('hex');
function checked(fields) {
  try { return street(fields); }
  catch(error) { throw new StudioError(error.message); }
}

export function streetSets(db,write,project,insertRevision) {
  const latest=p=>db.prepare('SELECT id,version FROM street_set WHERE project_id=? ORDER BY version DESC LIMIT 1').get(p);
  function source(p,id) {
    const row=db.prepare('SELECT * FROM street_set WHERE project_id=? AND id=?').get(p,id);
    if (!row) throw new StudioError('Choose a street in this project.',404);
    if(row.digest!==recipeHash(p,id,row.recipe)) throw conflict();
    return {row,config:checked(JSON.parse(row.recipe))};
  }
  function open(p,id) {
    const {row,config}=source(p,id);
    const previous=row.source?source(p,row.source):null;
    const set=layout(config);
    const revision=db.prepare('SELECT revision FROM street_build WHERE street=?').get(id)?.revision??null;
    return { id, config, from:row.source, digest:row.digest, created:row.created, version:row.version,
      current:latest(p)?.id===id, revision, checks:checkStreet(set),
      previous:previous?.config??null, compared:previous?.row.version??null,
      delta:previous?changes(layout(previous.config),set):null };
  }
  function list(p) {
    project(p);
    return db.prepare(`SELECT id,version,created,json_extract(recipe,'$.name') AS name FROM street_set
      WHERE project_id=? ORDER BY version DESC LIMIT 50`).all(p);
  }
  function save(p,fields) {
    const { id, parent, from }=fields;
    if(![id,...[parent,from].filter(k=>k!=='')].every(k=>typeof k==='string'&&identifier.test(k))) throw conflict();
    const config=checked(fields);
    const recipe=JSON.stringify(config),digest=recipeHash(p,id,recipe);
    return write(()=>{
      project(p);
      const sent=db.prepare('SELECT * FROM street_set WHERE id=?').get(id);
      if(sent) {
        if(sent.project_id!==p||sent.digest!==digest||(sent.parent??'')!==parent||(sent.source??'')!==from) throw conflict();
        return open(p,id);
      }
      const current=latest(p);
      if((current?.id??'')!==parent||!!parent!==!!from) throw conflict();
      if(from)source(p,from);
      db.prepare('INSERT INTO street_set VALUES (?,?,?,?,?,?,?,?)')
        .run(id,p,parent||null,from||null,(current?.version??0)+1,new Date().toISOString(),recipe,digest);
      return open(p,id);
    });
  }
  function canBuild(p,id,digest) {
    if(project(p).media!=='game')throw new StudioError('Save a browser game from a game project.',409);
    const take=open(p,id);
    if(take.digest!==digest)throw conflict();
    if(!take.checks.clear)throw new StudioError('Check collision and camera positions before building.',409);
    return take;
  }
  function build(p,id,digest,data) {
    return write(()=>{
      const take=canBuild(p,id,digest);
      if(take.revision)throw conflict();
      if(data?.provenance?.source!=='street'||!data.provenance.offlineHtml)throw new StudioError('Check the packaged street.',409);
      const key=insertRevision(p,{destination:'browser',label:'Street · v'+take.version+' · '+id.slice(0,8),
        notes:'Find three stars and light the beacon. Watch the four shots or explore on the map.'},null,null,data);
      db.prepare('INSERT INTO street_build VALUES(?,?)').run(id,key);
      return key;
    });
  }
  return { open, list, save, canBuild, build };
}
