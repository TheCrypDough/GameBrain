import { StudioError } from '../studio-fields.mjs';
import { hash, sources } from './scene.mjs';
import { route, measure } from './plan.mjs';

export const scoutSchema=`
  CREATE TABLE IF NOT EXISTS location_scout (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    version INTEGER NOT NULL, parent TEXT REFERENCES location_scout(id),
    created TEXT NOT NULL, record TEXT NOT NULL CHECK(json_valid(record)),
    digest TEXT NOT NULL, UNIQUE(project_id,version)
  ) STRICT;
  PRAGMA user_version=135;
`;

const image=`SELECT v.id,v.asset_id,a.title,v.label,v.credit,v.rights,v.sha256
  FROM library_version v JOIN project_library_version p ON p.version_id=v.id
  JOIN library_asset a ON a.id=v.asset_id
  WHERE p.project_id=? AND v.preview IN ('image/png','image/jpeg')`;
const guid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const stale=()=>new StudioError('The saved survey, map or project changed. Reopen this location before saving.',409);

export function scouts(db,write,project,library) {
  const photos=p=>db.prepare(image+' ORDER BY v.rowid DESC LIMIT 80').all(p);
  const findPhoto=(p,id)=>db.prepare(image+' AND v.id=?').get(p,id);
  function captured(p,plan) {
    const ids=[...new Set(plan.stops.map(s=>s.photo).filter(Boolean))];
    return ids.map(id=>{
      const item=findPhoto(p,id);
      if(!item)throw new StudioError('Pin the exact comparison still in this project or clear it from the stop.',409);
      return {id,sha256:item.sha256};
    });
  }
  function list(p) {
    project(p);
    return db.prepare(`SELECT id,version,created,json_extract(record,'$.plan.name') AS name
      FROM location_scout WHERE project_id=? ORDER BY version DESC LIMIT 80`).all(p);
  }
  function open(p,id) {
    const item=db.prepare('SELECT * FROM location_scout WHERE id=? AND project_id=?').get(id,p);
    if(!item)throw new StudioError('Choose a location saved in this project.',404);
    const {version,parent,record,digest,created}=item;
    if(hash([p,id,version,parent,record])!==digest)throw stale();
    return {id,p,version,parent,digest,created,...JSON.parse(record)};
  }
  function input(p,key,expected) {
    const source=sources(library,p,key);
    if (source.digest!==expected)throw stale();
    return source;
  }
  function choices(p,take) {
    const items=photos(p);
    for (const expected of take?.photos??[]) {
      const item=findPhoto(p,expected.id);
      if (item?.sha256!==expected.sha256) throw new StudioError('Re-pin the saved comparison still to reopen this survey.',409);
      if (!items.some(row=>row.id===expected.id))items.push(item);
    }
    return items;
  }
  function save(p,fields,verified) {
    const {id,latest,from,key,stamp}=fields;
    if (!guid.test(id)||![latest,from].every(k=>k===''||guid.test(k))) throw stale();
    const {scene,field}=verified;
    let plan;
    try {plan=route(JSON.parse(fields.plan),field);}
    catch(error){throw new StudioError(error instanceof SyntaxError?'Check the stop list.':error.message);}
    const report=measure(plan,field);
    return write(()=>{
      project(p);
      const source=input(p,key,stamp);
      const photos=captured(p,plan);
      if (photos.length && fields.permissions!=='yes')throw new StudioError('Confirm private reference rights for the stills.');
      const record=JSON.stringify({key,stamp,plan,report,photos,counts:scene.counts,
        triangles:(scene.terrain.length+scene.city.length+scene.street.length)/9});
      const sent=db.prepare('SELECT * FROM location_scout WHERE id=?').get(id);
      if(sent) {
        if(sent.project_id!==p||sent.record!==record||(sent.parent??'')!==from)throw stale();
        return open(p,id);
      }
      const last=list(p)[0];
      if((last?.id??'')!==latest)throw stale();
      if(from&&open(p,from).stamp!==source.digest)throw stale();
      const version=(last?.version??0)+1, parent=from||null;
      db.prepare('INSERT INTO location_scout VALUES(?,?,?,?,?,?,?)')
        .run(id,p,version,parent,new Date().toISOString(),record,hash([p,id,version,parent,record]));
      return open(p,id);
    });
  }
  return {choices,list,open,input,save};
}
