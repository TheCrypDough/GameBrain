import { createHash,randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { sourceCheck } from '../survey/span-store.mjs';
import { maxImages,totalLimit,trainingPoints } from './coverage.mjs';
import { checkNewView } from './new-view.mjs';

export const viewCheckSchema=`
  CREATE TABLE IF NOT EXISTS camera_view_check(
    id TEXT PRIMARY KEY, capture TEXT NOT NULL REFERENCES place_reconstruction(capture),
    version INTEGER NOT NULL CHECK(version>0), photo TEXT NOT NULL REFERENCES library_version(id),
    revision TEXT NOT NULL REFERENCES place_caption(id), sha256 TEXT NOT NULL,
    pose TEXT NOT NULL CHECK(json_valid(pose)), digest TEXT NOT NULL, created TEXT NOT NULL,
    UNIQUE(capture,version), UNIQUE(capture,photo,revision)
  ) STRICT;
  PRAGMA user_version=152;
`;
const join=` FROM camera_view_check c JOIN place_reconstruction r ON r.capture=c.capture
  JOIN studio_place s ON s.id=r.place WHERE s.project_id=?`;
export const viewCheckReference='SELECT c.version'+join+' AND c.id=?';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const stale=()=>new StudioError('This pass or one of its photos changed. Reopen the camera check.',409);
const missing=()=>new StudioError('Choose a photo check in this project and camera pass.',404);
const pin=()=>new StudioError('Pin the camera check, the model and the matched photos here before comparing.',409);

function read(record,row){
  const {id,capture,version,photo,revision,sha256,pose,digest,created}=row;
  if(capture!==record.capture||hash([record.digest,id,version,photo,revision,sha256,pose,created])!==digest)throw stale();
  return {id,capture,place:record.place,version,photo,revision,sha256,pose:JSON.parse(pose),created};
}

// A check belongs to the fixed camera solution. Every model trained from it
// can be viewed from that camera, without re-fitting or editing a saved pass.
export function viewCheckBook(db,write,places){
  const book=places.reconstruction;
  function open(p,id,capture){
    const row=db.prepare('SELECT c.*,r.place'+join+' AND c.id=?').get(p,id);
    if(!row||capture&&row.capture!==capture)throw missing();
    return read(book.get(p,row.place,row.capture),row);
  }
  function history(p,place,capture){
    const record=sourceCheck(book,p,place,capture);
    return db.prepare('SELECT c.*'+join+' AND c.capture=? ORDER BY c.version DESC LIMIT 12')
      .all(p,record.capture).map(row=>read(record,row));
  }
  function inputs(p,place,capture,fields){
    if(fields.cleared!=='yes')throw new StudioError('Confirm permission to compare these photos on this host.');
    const pass=book.get(p,place,capture);
    const source=pass.parent?book.get(p,place,pass.parent):pass;
    if(!source.pinned||!pass.pinned)throw pin();
    if(pass.digest!==fields.digest||source.kind!=='coverage')throw stale();
    const images=new Map(places.pictures(p,place).map(v=>[v.version,v]));
    const extra=images.get(fields.photo);
    if(!extra?.pinned||extra.revision!==fields.revision||extra.role==='plan')throw stale();
    if(source.sources.some(v=>v.version===extra.version||v.sha256===extra.sha256))
      throw new StudioError('Choose a different photo. This one was already in the pass.');
    let size=extra.size;
    const pins=[];
    const versions=[];
    for(const {index} of source.report.poses){
      const v=source.sources[index],image=images.get(v.version);
      if(!image?.pinned||image.sha256!==v.sha256||image.role==='plan')throw pin();
      pins[index]={...image,id:image.version};
      size+=image.size;
      versions.push(image.revision);
    }
    if(size>totalLimit)throw new StudioError('Keep matched photos plus the extra photo to 320 MiB or less.');
    pins[maxImages]={...extra,id:extra.version};
    const prior=db.prepare('SELECT * FROM camera_view_check WHERE capture=? AND photo=? AND revision=?')
      .get(source.capture,extra.version,extra.revision);
    const signature=hash([pass.digest,source.digest,versions,extra.version,extra.sha256,extra.revision]);
    return {source,pins,extra,signature,prior:prior?read(source,prior):null};
  }
  function keep(p,place,capture,fields,task,points,location){
    let pose;
    try{
      const {report}=task.source;
      pose=JSON.stringify(checkNewView(report,trainingPoints(points,report),location));
    }catch{throw new StudioError('Could not place this photo reliably. Try another nearby view with more shared detail.',422);}
    return write(()=>{
      const {source,extra,prior,signature}=inputs(p,place,capture,fields);
      if(signature!==task.signature)throw stale();
      if(prior)return prior;
      const {version:photo,revision,sha256}=extra;
      const version=db.prepare('SELECT COALESCE(MAX(version),0)+1 AS n FROM camera_view_check WHERE capture=?').get(source.capture).n;
      const id=randomUUID(),created=new Date().toISOString();
      const digest=hash([source.digest,id,version,photo,revision,sha256,pose,created]);
      db.prepare('INSERT INTO camera_view_check VALUES(?,?,?,?,?,?,?,?,?)')
        .run(id,source.capture,version,photo,revision,sha256,pose,digest,created);
      return open(p,id,source.capture);
    });
  }
  return {open,history,inputs,keep};
}
