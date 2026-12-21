import { createHash,randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { compareSpan } from './span.mjs';

export const spanSchema=`
  CREATE TABLE IF NOT EXISTS camera_distance_check(
    id TEXT PRIMARY KEY, capture TEXT NOT NULL REFERENCES place_reconstruction(capture),
    version INTEGER NOT NULL CHECK(version>0), evidence TEXT NOT NULL CHECK(json_valid(evidence)),
    signature TEXT NOT NULL, digest TEXT NOT NULL, created TEXT NOT NULL,
    UNIQUE(capture,version), UNIQUE(capture,signature)
  ) STRICT;
  PRAGMA user_version=150;
`;
const join=` FROM camera_distance_check c JOIN place_reconstruction r ON r.capture=c.capture
  JOIN studio_place s ON s.id=r.place WHERE s.project_id=?`;
export const spanReference='SELECT c.version'+join+' AND c.id=?';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const stale=()=>new StudioError('Reopen this camera check and choose the original photos again.',409);
const missing=()=>new StudioError('Choose a distance check in this project and set.',404);

export function sourceCheck(book,p,place,capture){
  const model=book.get(p,place,capture);
  const record=model.parent?book.get(p,place,model.parent):model;
  if(record.kind!=='coverage')throw stale();
  return record;
}

export function spanBook(db,write,places){
  const book=places.reconstruction;
  function read(record,row){
    const {id,version,created,signature,evidence,digest,capture}=row;
    if(record.capture!==capture||hash([record.digest,evidence])!==signature||
       hash([id,capture,version,signature,created])!==digest)throw stale();
    try{
      const {value,...stats}=compareSpan(record,JSON.parse(evidence));
      return {id,version,capture,created,place:record.place,value,stats};
    }catch{throw stale();}
  }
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
  function keep(p,place,capture,digest,input){
    return write(()=>{
      const record=book.get(p,place,capture);
      if(!record.pinned||record.kind!=='coverage'||record.digest!==digest)throw stale();
      let value;
      try{({value}=compareSpan(record,input));}
      catch(e){throw new StudioError(e.message);}
      const versions=new Set(places.rooms.sources(p,place).map(v=>v.version));
      for(const span of [value.reference,value.sample].filter(Boolean)){
        const indices=span.kind==='detail'?span.pairs.flat().map(m=>m.index):span.indices;
        if(!indices.every(i=>versions.has(record.sources[i].version)))
          throw new StudioError('Pin the original views again to save this check.',409);
      }
      const evidence=JSON.stringify(value),signature=hash([record.digest,evidence]);
      const prior=db.prepare('SELECT * FROM camera_distance_check WHERE capture=? AND signature=?').get(capture,signature);
      if(prior)return read(record,prior);
      const version=db.prepare('SELECT COALESCE(MAX(version),0)+1 AS n FROM camera_distance_check WHERE capture=?').get(capture).n;
      const id=randomUUID(),created=new Date().toISOString();
      db.prepare('INSERT INTO camera_distance_check VALUES(?,?,?,?,?,?,?)')
        .run(id,capture,version,evidence,signature,hash([id,capture,version,signature,created]),created);
      return open(p,id,capture);
    });
  }
  return {open,history,keep};
}
