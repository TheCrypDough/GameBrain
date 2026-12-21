import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {takeData,stamp,failed} from './recipe.mjs';
import {convert} from './package.mjs';
import {blockFilm,blockStamp} from './film.mjs';
import {exportPlan} from '../rooms/transfer.mjs';

export const blockSchema=`
  CREATE TABLE IF NOT EXISTS block_take(
    id TEXT PRIMARY KEY, source TEXT NOT NULL REFERENCES place_layout(id),
    version INTEGER NOT NULL, created TEXT NOT NULL, digest TEXT NOT NULL,
    record TEXT NOT NULL CHECK(json_valid(record)),
    UNIQUE(source,version), UNIQUE(source,digest)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS block_movie(
    take TEXT PRIMARY KEY REFERENCES block_take(id),
    pin TEXT UNIQUE NOT NULL REFERENCES library_version(id),
    report TEXT NOT NULL CHECK(json_valid(report))
  ) STRICT;
  PRAGMA user_version=145;
`;

const join=`FROM block_take b JOIN place_layout l ON b.source=l.id WHERE l.project_id=? AND b.id=?`;
export const blockReference='SELECT b.version AS version '+join;
const absent=()=>new StudioError('Choose a block version from this project and location.',404);

function matches(take,report,size){
  const {version,status,closed,stamp,frames,fps,branch,bytes,runtime,elapsed,budget}=report??{};
  const plan=blockFilm(take.record);
  if(version!==1||status!=='verified'||closed!==true||stamp!==blockStamp(plan)||frames!==240||
    fps!==24||branch!=='orbit'||!Number.isSafeInteger(bytes)||bytes<=0||bytes!==size||
    typeof runtime!=='string'||!/^Chromium [\d.]{1,28}$/u.test(runtime)||
    !Number.isInteger(elapsed)||elapsed<1||!Number.isInteger(budget)||budget<1)throw failed();
  return {version,status,closed,stamp,frames,fps,branch,bytes,runtime,elapsed,budget};
}

export function blockStore(db,write,library){
  const rooms=library.places.rooms;
  function open(p,id,source,space){
    const row=db.prepare('SELECT b.*,l.revision AS layout,l.space '+join).get(p,id);
    if(!row||source&&row.source!==source||space&&row.space!==space)throw absent();
    const record=JSON.parse(row.record);
    const check=stamp([row.source,record]);
    if(row.digest!==check)throw failed();
    return {id,source:row.source,space:row.space,layout:row.layout,version:row.version,
      created:row.created,digest:row.digest,record};
  }
  function history(p,key){
    rooms.scope(p,key);
    return db.prepare(`SELECT b.id,b.source,l.revision AS layout,b.version,b.created,
      m.pin IS NOT NULL AS movie FROM block_take b JOIN place_layout l ON b.source=l.id
      LEFT JOIN block_movie m ON m.take=b.id WHERE l.project_id=? AND l.space=?
      ORDER BY b.rowid DESC LIMIT 60`).all(p,key);
  }

  async function save(p,key,source,input,recheck=()=>{}){
    if(!source)throw absent();
    const layout=rooms.latest(p,key,source);
    if(!layout.plan.walls.length&&!layout.plan.props.length&&!layout.plan.floors.length)throw failed();
    const base=await convert(exportPlan(layout.plan));
    const record=takeData(input,base),digest=stamp([source,record]);
    return write(()=>{
      recheck();
      if(rooms.latest(p,key,source).sha256!==layout.sha256)throw failed();
      const prior=db.prepare('SELECT id FROM block_take WHERE source=? AND digest=?').get(source,digest);
      if(prior)return open(p,prior.id,source,key);
      const version=db.prepare('SELECT COALESCE(MAX(version),0)+1 AS v FROM block_take WHERE source=?').get(source).v;
      const id=randomUUID();
      db.prepare('INSERT INTO block_take VALUES(?,?,?,?,?,?)')
        .run(id,source,version,new Date().toISOString(),digest,JSON.stringify(record));
      return open(p,id,source,key);
    });
  }
  function movie(p,take){
    const film=db.prepare(`SELECT v.asset_id,v.id,v.sha256,v.size,m.report FROM block_movie m
      JOIN library_version v ON m.pin=v.id JOIN block_take b ON b.id=m.take
      JOIN place_layout l ON l.id=b.source WHERE m.take=? AND l.project_id=?`).get(take.id,p);
    if(!film)return null;
    return {...film,report:matches(take,JSON.parse(film.report),film.size)};
  }
  function keep(p,take,file,report){
    return write(()=>{
      const now=open(p,take.id,take.source,take.space);
      if(now.digest!==take.digest)throw failed();
      const prior=movie(p,now);
      if(prior)return {assetId:prior.asset_id,versionId:prior.id};
      if(file.filename!=='block-orbit.mp4'||file.kind!=='video'||file.preview!=='video/mp4')throw failed();
      const clean=matches(now,report,file.size);
      const pin=library.saveBlockMovie(p,now.layout,now.version,now.record.score,file);
      db.prepare('INSERT INTO block_movie VALUES(?,?,?)').run(now.id,pin.versionId,JSON.stringify(clean));
      return pin;
    });
  }
  return {open,save,history,movie,keep};
}
