import { createHash } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { missingPins } from '../library-restore.mjs';
import { fileLimit } from './input.mjs';
import { aligned } from './align.mjs';
import { cameraMatch } from './scan-kit.mjs';
import { cameraPlan,preview } from './plan.mjs';

export const splatSchema=`
  CREATE TABLE IF NOT EXISTS splat_walk (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    version INTEGER NOT NULL, parent TEXT REFERENCES splat_walk(id),
    created TEXT NOT NULL, record TEXT NOT NULL CHECK(json_valid(record)),
    digest TEXT NOT NULL, UNIQUE(project_id,version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS splat_review (
    id TEXT PRIMARY KEY, walk TEXT NOT NULL REFERENCES splat_walk(id),
    previous TEXT REFERENCES splat_review(id), frame INTEGER NOT NULL, note TEXT NOT NULL,
    decision TEXT NOT NULL CHECK(decision IN ('approve','hold')), created TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS splat_review_history ON splat_review(walk);
  PRAGMA user_version=137;
`;
const uid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const stale=()=>new StudioError('The capture, review or route changed. Reopen this version before saving.',409);
const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const query=`SELECT v.*,a.title FROM project_library_version p
  JOIN library_version v ON v.id=p.version_id JOIN library_asset a ON a.id=v.asset_id
  WHERE p.project_id=? AND (lower(v.filename) LIKE '%.splat' OR lower(v.filename) LIKE '%.ply' OR lower(v.filename) LIKE '%.spz')
  AND v.size BETWEEN 1 AND ${fileLimit}`;

export function captures(db,write,project) {
  const choices=p=>db.prepare(query+' ORDER BY p.rowid DESC LIMIT 80').all(p);
  function source(p,key,expected) {
    project(p);
    let stamp,pin;
    if(key==='orrery')stamp=hash(['orrery',1]);
    else{
      pin=uid.test(key)&&db.prepare(query+' AND v.id=?').get(p,key);
      if(!pin)throw new StudioError('Choose a Gaussian capture pinned in this project, up to 64 MiB.',409);
      stamp=hash([key,pin.sha256,pin.size,pin.filename,pin.credit,pin.rights]);
    }
    if(expected!==undefined&&stamp!==expected)throw stale();
    return {key,stamp,pin};
  }
  const list=p=>db.prepare(`SELECT id,version,created,json_extract(record,'$.plan.name') AS name FROM splat_walk
    WHERE project_id=? ORDER BY version DESC LIMIT 80`).all(p);
  function open(p,id) {
    const row=db.prepare('SELECT * FROM splat_walk WHERE project_id=? AND id=?').get(p,id);
    if(!row)throw new StudioError('Open a camera pass from this project.',404);
    const {record,version,parent,created,digest}=row;
    if(hash([p,id,version,parent,record])!==digest)throw stale();
    return {id,p,version,parent,created,digest,renderer:1,...JSON.parse(record)};
  }
  function save(p,fields,model) {
    const {id,latest,from,key,stamp}=fields;
    if(!uid.test(id)||![latest,from].every(v=>v===''||uid.test(v)))throw stale();
    let plan,report;
    try{
      plan=cameraPlan(JSON.parse(fields.plan));
      const {size,center,data}=aligned(model.points,plan.scale);
      const {images,stops,distance,peak,contacts}=preview(plan);
      report={count:model.count,sampled:model.points.length/14,visible:data.length/16,directional:model.directional,
        frames:images.length,stops,distance,peak,contacts:contacts.length,size,center};
    }catch(e){throw new StudioError(e instanceof SyntaxError?'Check the camera settings.':e.message);}
    return write(()=>{
      const {pin}=source(p,key,stamp);
      if(pin&&fields.permissions!=='yes')throw new StudioError('Confirm the rights for private use of this capture.');
      const renderer=model.degree?3:2;
      const record=JSON.stringify({key,stamp,plan,report,renderer});
      const existing=db.prepare('SELECT * FROM splat_walk WHERE id=?').get(id);
      if(existing){
        const versions=[record,JSON.stringify({key,stamp,plan,report,renderer:2}),JSON.stringify({key,stamp,plan,report})];
        if(existing.project_id!==p||!versions.includes(existing.record)||(existing.parent??'')!==from)throw stale();
        return open(p,id);
      }
      const last=list(p)[0];
      const parentTake=from&&open(p,from);
      if((last?.id??'')!==latest||parentTake&&parentTake.stamp!==stamp)throw stale();
      if(plan.track){
        const old=parentTake?.plan;
        const inherited=old?.track&&JSON.stringify(plan.track)===JSON.stringify(old.track);
        if(!parentTake||!inherited&&(cameraMatch(parentTake)!==plan.track.source||
           notes(p,from)[0]?.decision!=='approve')||
           JSON.stringify(plan.scale)!==JSON.stringify(old.scale)||
           JSON.stringify(plan.climbs)!==JSON.stringify(old.climbs)||
           plan.stops.some((stop,i)=>stop.level!==old.stops[i]?.level)||
           JSON.stringify(report.stops)!==JSON.stringify(parentTake.report.stops))
          throw new StudioError('Reopen the original pass and check its picture approval, floor and timing.',409);
      }
      const version=(last?.version??0)+1,parent=from||null;
      db.prepare('INSERT INTO splat_walk VALUES(?,?,?,?,?,?,?)')
        .run(id,p,version,parent,new Date().toISOString(),record,hash([p,id,version,parent,record]));
      return open(p,id);
    });
  }
  function notes(p,walk) {
    open(p,walk);
    return db.prepare('SELECT * FROM splat_review WHERE walk=? ORDER BY rowid DESC LIMIT 80').all(walk);
  }
  function review(p,walk,fields){
    const {id,previous,digest,note,decision}=fields;
    return write(()=>{
      const take=open(p,walk);
      if(!uid.test(id)||take.digest!==digest)throw stale();
      if(decision!=='approve'&&decision!=='hold')throw new StudioError('Choose a review decision.');
      if(decision==='approve'){
        source(p,take.key,take.stamp);
        if(fields.checked!=='yes')throw new StudioError('Watch the silent pass. Check orientation, scale, framing, people, privacy and gaps first.');
      }
      const frame=Number(fields.frame);
      if(!/^(?:0|[1-9]\d{0,3})$/u.test(fields.frame)||frame>=take.report.frames)
        throw new StudioError('Choose a frame in this camera pass.');
      if(typeof note!=='string'||note.length>320||!note.trim()||/[\u0000-\u001f\u007f]/u.test(note))
        throw new StudioError('Write one line of up to 320 characters about this frame.');
      const prior=db.prepare('SELECT * FROM splat_review WHERE id=?').get(id);
      if(prior){
        if(prior.walk!==walk||(prior.previous??'')!==previous||prior.note!==note.trim()||
          prior.frame!==frame||prior.decision!==decision)throw stale();
        return;
      }
      if((notes(p,walk)[0]?.id??'')!==previous)throw stale();
      db.prepare('INSERT INTO splat_review VALUES(?,?,?,?,?,?,?)')
        .run(id,walk,previous||null,frame,note.trim(),decision,new Date().toISOString());
    });
  }
  // The browser revision owns the actual HTML. Keep its link to the
  // private camera in the build record, never in the playable file.
  function games(p,walk,label=null){
    return db.prepare(`SELECT r.id,r.label,b.build ->> '$.files[0].sha256' AS sha256
      FROM revision r JOIN revision_web_build b ON r.id=b.revision_id
      WHERE r.project_id=? AND b.build ->> '$.scanGame.walk'=? AND (? IS NULL OR r.label=?)
      ORDER BY r.rowid DESC LIMIT 6`).all(p,walk,label,label);
  }
  function restore(p,id){
    const {key}=open(p,id);
    return key==='orrery'?[]:missingPins(db,p,[['Original capture',key]]);
  }
  return {choices,source,list,open,restore,save,notes,review,games};
}
