import { reconstructionBook } from '../reconstruction/store.mjs';
import { layoutBook } from '../rooms/store.mjs';
import { randomUUID,createHash } from 'node:crypto';
import { choice,StudioError } from '../studio-fields.mjs';
import { location,types,oneLine } from './location.mjs';
import { photoLimit } from '../splats/photo-worker.mjs';

export const placeSchema=`
  CREATE TABLE IF NOT EXISTS studio_place(
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    record TEXT NOT NULL CHECK(json_valid(record)), created TEXT NOT NULL,
    UNIQUE(project_id,record)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS place_picture(
    id TEXT PRIMARY KEY, place TEXT NOT NULL REFERENCES studio_place(id),
    version TEXT NOT NULL REFERENCES library_version(id),
    review TEXT NOT NULL CHECK(json_valid(review)), created TEXT NOT NULL,
    source_key TEXT NOT NULL, UNIQUE(place,source_key)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS place_caption(
    id TEXT PRIMARY KEY, picture TEXT NOT NULL REFERENCES place_picture(id),
    role TEXT NOT NULL, note TEXT NOT NULL, created TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS place_caption_history ON place_caption(picture);
  PRAGMA user_version=140;
`;
const stale=()=>new StudioError('The place or image changed. Reopen it and try again.',409);
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const now=()=>new Date().toISOString();
export function caption({role,note}){
  return {role:choice(role,types,'view'),note:note?oneLine(note,'Description',220):''};
}
export function permission(fields){
  if(fields.cleared!=='yes')throw new StudioError('Review the source, permission and people before collecting a photo.');
  return caption(fields);
}
export function placeBook(db,write,project,saveVersion,pinVersion){
  function readPlace({id,record,created}){
    return {id,created,...JSON.parse(record)};
  }
  function open(p,id){
    const row=db.prepare('SELECT * FROM studio_place WHERE project_id=? AND id=?').get(p,id);
    if(!row)throw new StudioError('Open a place in this project.',404);
    return readPlace(row);
  }
  function list(p){
    project(p);
    return db.prepare('SELECT * FROM studio_place WHERE project_id=? ORDER BY rowid DESC').all(p).map(readPlace);
  }
  function add(p,fields,point,privateSet=false){
    const site=privateSet?{name:oneLine(fields.name,'Place name',96),localOnly:true}:location(fields);
    if(point&&(point.latitude!==site.latitude||point.longitude!==site.longitude))throw stale();
    const record=JSON.stringify({...site,...(point&&{source:{name:point.name,qid:point.qid}})});
    return write(()=>{
      project(p);
      const same=db.prepare('SELECT id FROM studio_place WHERE project_id=? AND record=?').get(p,record);
      if(same)return same.id;
      const id=randomUUID();
      db.prepare('INSERT INTO studio_place VALUES(?,?,?,?)').run(id,p,record,now());
      return id;
    });
  }
  const visible=`SELECT x.id,x.version,x.review,x.created,x.source_key,v.asset_id,a.title,v.label,v.filename,v.size,v.sha256,
    v.credit,v.rights,v.source,v.preview,c.role,c.note,c.id AS revision,
    EXISTS(SELECT 1 FROM project_library_version pin WHERE pin.version_id=x.version AND pin.project_id=?) AS pinned
    FROM place_picture x JOIN library_version v ON v.id=x.version JOIN library_asset a ON a.id=v.asset_id
    JOIN place_caption c ON c.rowid=(SELECT max(rowid) FROM place_caption WHERE picture=x.id) WHERE x.place=?`;
  function pictures(p,place){
    open(p,place);
    return db.prepare(visible+' ORDER BY x.rowid DESC').all(p,place).map(row=>({...row,review:JSON.parse(row.review)}));
  }
  function describe(id,{role,note}){
    db.prepare('INSERT INTO place_caption VALUES(?,?,?,?,?)').run(randomUUID(),id,role,note,now());
  }
  function edit(p,place,id,fields){
    const value=caption(fields);
    write(()=>{
      open(p,place);
      const row=db.prepare(visible+' AND x.id=?').get(p,place,id);
      if(!row||!row.pinned)throw stale();
      if(row.note===value.note&&row.role===value.role)return;
      if(row.revision!==fields.revision)throw stale();
      describe(id,value);
    });
  }
  function retain(p,place,fields,entries){
    const label=permission(fields);
    if(entries.length<1||entries.length>8)throw new StudioError('Choose one to eight images.');
    return write(()=>{
      open(p,place);
      const pins=[];
      for(const {info,snapshot,pin,record} of entries){
        let version=null;
        if(pin){
          version=db.prepare(`SELECT v.* FROM library_version v JOIN project_library_version l ON l.version_id=v.id
            WHERE l.project_id=? AND v.id=? AND v.preview IN ('image/jpeg','image/png','image/webp')`).get(p,pin.id);
          if(!version||version.sha256!==pin.sha256||version.size>photoLimit)throw stale();
        }
        if(!!version===!!snapshot||snapshot&&(snapshot.kind!=='image'||snapshot.size>photoLimit))throw stale();
        const key=version?'pin:'+version.id:digest([snapshot.sha256,info,record]);
        const prior=db.prepare(visible+' AND (x.source_key=? OR x.version=?)').get(p,place,key,version?.id??'');
        if(prior){
          if(!prior.pinned)throw new StudioError('This image is already in the place. Pin its original version again in Library.',409);
          if(prior.role!==label.role||prior.note!==label.note)
            throw new StudioError('This image is here already. Change its view or description on the saved image.',409);
          pins.push({versionId:prior.version,assetId:prior.asset_id});
          continue;
        }
        const saved=version?{assetId:version.asset_id,versionId:version.id}:saveVersion(null,info,snapshot);
        pinVersion(p,saved.versionId);
        const id=randomUUID();
        db.prepare('INSERT INTO place_picture VALUES(?,?,?,?,?,?)')
          .run(id,place,saved.versionId,JSON.stringify(record),now(),key);
        describe(id,label);
        pins.push(saved);
      }
      return pins;
    });
  }
  const reconstruction=reconstructionBook(db,write,open,pictures,saveVersion,pinVersion);
  const rooms=layoutBook(db,write,project,open,pictures,reconstruction);
  function insertFloor(p,plan){
    if(!db.isTransaction)throw new Error('Save survey floors with their connected location.');
    const site=oneLine(plan.name,'Place name',76),id=randomUUID();
    const exists=db.prepare('SELECT 1 FROM studio_place WHERE project_id=? AND record=?');
    let n=1,record;
    do{
      record=JSON.stringify({name:n===1?site:site+' ('+n+')',localOnly:true});
      n++;
    }while(exists.get(p,record));
    db.prepare('INSERT INTO studio_place VALUES(?,?,?,?)').run(id,p,record,now());
    return rooms.firstFloor(p,id,plan);
  }
  return {add,list,open,pictures,retain,edit,insertFloor,rooms,reconstruction};
}
