import { randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { follow } from './navigation.mjs';
import { hash,changed } from './film.mjs';

export const movieSchema=`
  CREATE TABLE IF NOT EXISTS room_movie(
    id TEXT PRIMARY KEY, source TEXT NOT NULL REFERENCES place_layout(id),
    version INTEGER NOT NULL, created TEXT NOT NULL, digest TEXT NOT NULL,
    style TEXT NOT NULL CHECK(json_valid(style)), pin TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    report TEXT NOT NULL CHECK(json_valid(report)), seal TEXT NOT NULL,
    UNIQUE(source,digest), UNIQUE(source,version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS room_movie_note(
    id TEXT PRIMARY KEY, movie TEXT NOT NULL REFERENCES room_movie(id),
    frame INTEGER NOT NULL, focus TEXT NOT NULL, created TEXT NOT NULL,
    UNIQUE(movie,frame,focus)
  ) STRICT;
  PRAGMA user_version=148;
`;

const from=' FROM room_movie m JOIN place_layout l ON l.id=m.source ';
const noteJoin=' JOIN room_movie_note n ON n.movie=m.id WHERE l.project_id=? AND n.id=?';
export const movieReference='SELECT m.version'+from+noteJoin;
const unavailable=()=>new StudioError('Choose a saved movie from this project and place.',404);

export function verifyMovieReport(take,report,bytes,stamp){
  const {version,status,closed,frames,fps,branch,runtime,elapsed,budget}=report??{};
  if(version!==1||status!=='verified'||closed!==true||stamp!==report.stamp||!/^[a-f0-9]{64}$/.test(stamp)||
    frames!==take.frames||frames<1||fps!==24||branch!=='walk'||bytes!==report.bytes||!Number.isSafeInteger(bytes)||
    bytes<1||typeof runtime!=='string'||!/^Chromium [\d.]{1,28}$/u.test(runtime)||
    !Number.isInteger(elapsed)||elapsed<1||!Number.isInteger(budget)||budget<=0)throw changed();
  return {version,status,closed,frames,fps,branch,runtime,elapsed,budget,stamp,bytes};
}

export function movieStore(db,write,library){
  const rooms=library.places.rooms;
  function prepare(p,key,id,style){
    if(!id)throw unavailable();
    const source=rooms.latest(p,key,id);
    const frames=follow(source.plan).length;
    if(!frames||hash(source.plan)!==source.sha256)throw changed();
    return {key,source:id,layout:source.revision,frames,style,digest:hash([1,id,source.sha256,style])};
  }
  function open(p,id,key){
    const row=db.prepare(`SELECT m.*,l.space,v.asset_id,v.size,v.sha256 ${from}
      JOIN library_version v ON v.id=m.pin WHERE l.project_id=? AND m.id=?`).get(p,id);
    if(!row||key&&key!==row.space)throw unavailable();
    const take=prepare(p,row.space,row.source,JSON.parse(row.style)),prior=JSON.parse(row.report);
    const report=verifyMovieReport(take,prior,row.size,prior.stamp);
    if(row.digest!==take.digest||row.seal!==hash([row.digest,row.pin,row.sha256,report]))throw changed();
    const pin={id:row.pin,asset_id:row.asset_id,size:row.size,sha256:row.sha256};
    return {...take,id,version:row.version,pin,report};
  }
  function byPin(p,pin){
    const row=db.prepare('SELECT m.id'+from+'WHERE l.project_id=? AND m.pin=?').get(p,pin);
    return row?open(p,row.id):null;
  }
  function list(p,key){
    return db.prepare('SELECT m.id,m.version,l.revision AS layout'+from+
      'WHERE l.project_id=? AND l.space=? ORDER BY m.rowid DESC LIMIT 60').all(p,key);
  }
  function find(p,take){
    const row=db.prepare('SELECT m.id'+from+'WHERE l.project_id=? AND m.source=? AND m.digest=?').get(p,take.source,take.digest);
    return row?open(p,row.id,take.key):null;
  }
  function keep(p,take,file,report,stamp){
    return write(()=>{
      const {source,key,style}=take;
      const now=prepare(p,key,source,style);
      if(now.digest!==take.digest||rooms.latest(p,key)?.id!==source)throw changed();
      const prior=find(p,now);
      if(prior)return {assetId:prior.pin.asset_id,versionId:prior.pin.id};
      if(file.filename!=='walkthrough.mp4'||file.kind!=='video'||file.preview!=='video/mp4')throw changed();
      const proof=verifyMovieReport(now,report,file.size,stamp);
      const version=db.prepare('SELECT COALESCE(MAX(version),0)+1 AS v FROM room_movie WHERE source=?').get(source).v;
      const pin=library.saveRoomMovie(p,now.layout,version,style,file);
      const seal=hash([now.digest,pin.versionId,file.sha256,proof]);
      db.prepare('INSERT INTO room_movie VALUES(?,?,?,?,?,?,?,?,?)').run(randomUUID(),source,version,
        new Date().toISOString(),now.digest,JSON.stringify(style),pin.versionId,JSON.stringify(proof),seal);
      return pin;
    });
  }
  function mark(p,key,id,frame,focus){
    return write(()=>{
      const take=open(p,id,key);
      if(!Number.isSafeInteger(frame)||frame<0||frame>=take.frames||!['camera','handoff','light','sound'].includes(focus))
        throw new StudioError('Choose a frame and a review topic.');
      const prior=db.prepare('SELECT id FROM room_movie_note WHERE movie=? AND frame=? AND focus=?').get(id,frame,focus);
      if(prior)return prior.id;
      const ref=randomUUID();
      db.prepare('INSERT INTO room_movie_note VALUES(?,?,?,?,?)').run(ref,id,frame,focus,new Date().toISOString());
      return ref;
    });
  }
  function note(p,id){
    const row=db.prepare('SELECT n.movie,n.frame,n.focus'+from+noteJoin).get(p,id);
    if(!row)throw unavailable();
    return {take:open(p,row.movie),frame:row.frame,focus:row.focus};
  }
  return {prepare,find,open,byPin,list,keep,mark,note};
}
