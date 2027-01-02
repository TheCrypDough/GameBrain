import { randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { hash,attest,renderLocation } from './film.mjs';
import { verifyMovieReport } from './film-store.mjs';

export const locationFilmSchema=`
  CREATE TABLE IF NOT EXISTS location_film(
    id TEXT PRIMARY KEY, walk TEXT NOT NULL REFERENCES location_walk(id),
    sound TEXT NOT NULL CHECK(sound IN ('silent','steps')), created TEXT NOT NULL,
    pin TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    report TEXT NOT NULL CHECK(json_valid(report)), seal TEXT NOT NULL,
    UNIQUE(walk,sound)
  ) STRICT;
  PRAGMA user_version=273;
`;

export const soundName=sound=>sound==='steps'?'Footsteps':'Silent';
const job=id=>'route-movie-'+id;
const damaged=()=>new StudioError('Restore the original route and film from a matching Studio backup.',409);
const seal=(p,walk,sound,pin,report)=>hash([p,walk.source,walk.id,walk.digest,sound,pin.id,pin.sha256,report]);
const timing=walk=>({frames:walk.frames.length});

export function locationFilmStore(db,write,library,walks){
  function list(p,walk){
    return db.prepare(`SELECT f.id,f.sound,f.report,f.seal,v.id AS pin,v.asset_id,v.size,v.sha256,
      (l.version_id IS NOT NULL) AS pinned
      FROM location_film f JOIN location_walk w ON w.id=f.walk
      JOIN connected_place c ON c.id=w.source JOIN library_version v ON v.id=f.pin
      LEFT JOIN project_library_version l ON l.version_id=v.id AND l.project_id=c.project_id
      WHERE c.project_id=? AND c.id=? AND f.walk=? ORDER BY f.rowid DESC`).all(p,walk.source,walk.id).map(row=>{
      const pin={id:row.pin,asset_id:row.asset_id,size:row.size,sha256:row.sha256};
      const stored=JSON.parse(row.report);
      const report=verifyMovieReport(timing(walk),stored,row.size,stored.stamp);
      if(seal(p,walk,row.sound,pin,report)!==row.seal)throw damaged();
      return {id:row.id,sound:row.sound,pin,report,pinned:Boolean(row.pinned)};
    });
  }
  function find(p,walk,sound){return list(p,walk).find(v=>v.sound===sound);}
  function keep(p,walk,sound,file,report,stamp){
    return write(()=>{
      const now=walks.open(p,walk.source,walk.id);
      if(now.digest!==walk.digest)throw damaged();
      const prior=find(p,now,sound);
      if(prior)return {assetId:prior.pin.asset_id,versionId:prior.pin.id};
      if(file.filename!=='walkthrough.mp4'||file.kind!=='video'||file.preview!=='video/mp4')throw damaged();
      const proof=verifyMovieReport(timing(now),report,file.size,stamp);
      const layout=db.prepare('SELECT version FROM connected_place WHERE project_id=? AND id=?').get(p,now.source);
      const saved=library.saveLocationMovie(p,layout.version,now.version,sound,file);
      const digest=seal(p,now,sound,{id:saved.versionId,sha256:file.sha256},proof);
      db.prepare('INSERT INTO location_film VALUES(?,?,?,?,?,?,?)').run(randomUUID(),now.id,sound,
        new Date().toISOString(),saved.versionId,JSON.stringify(proof),digest);
      return saved;
    });
  }
  function byPin(p,pin){
    const row=db.prepare(`SELECT f.walk,w.source,f.sound FROM location_film f JOIN location_walk w ON w.id=f.walk
      JOIN connected_place c ON c.id=w.source WHERE c.project_id=? AND f.pin=?`).get(p,pin);
    if(!row)return null;
    const walk=walks.open(p,row.source,row.walk);
    const {report}=find(p,walk,row.sound);
    return {...row,frames:report.frames};
  }
  return {list,find,keep,byPin};
}

export async function printRoute(p,id,key,action,path,tools){
  const {store,request,response,formData,filmPrinter,libraryFiles,check,redirect,fragment}=tools;
  const movies=store.locationFilms;
  if(action==='progress'&&request.method==='GET'){
    store.locationWalks.open(p,id,key);
    response.writeHead(200,{'Content-Type':'application/json'});
    return response.end(JSON.stringify(filmPrinter?.progress(job(key))??null));
  }
  if(request.method!=='POST'||action!=='movie')throw new StudioError('Choose a route to film.',405);
  const {sound,confirm,restore}=await formData(request,1024,['sound','confirm'],['restore']);
  const live=()=>{
    check();
    if(response.destroyed)throw new StudioError('Printing stopped. Reopen this route.',409);
  };
  live();
  if(confirm!=='yes'||!['silent','steps'].includes(sound))throw new StudioError('Choose the sound and confirm this private movie.');
  if(!libraryFiles)throw new StudioError('Enable the local Library to keep a movie.',409);
  const walk=store.locationWalks.open(p,id,key);
  const prior=movies.find(p,walk,sound);
  const where=path+'/'+key+'#movie-'+sound;
  const show=()=>request.headers.accept==='text/vnd.gamebrain.movie'?
    fragment(walk,movies.list(p,walk)):redirect(response,where);
  if(prior){
    try{await libraryFiles.verify(prior.pin);}catch{throw damaged();}
    live();
    if(restore===prior.pin.id&&!prior.pinned)store.library.pin(p,prior.pin.asset_id,prior.pin.id);
    return show();
  }
  if(restore)throw damaged();
  if(!filmPrinter?.ready)throw new StudioError('Enable local Chromium and FFmpeg on the Studio host.',409);
  const plan=renderLocation(walk,sound),stamp=attest(plan);
  await filmPrinter.print({source:'walk',plan,key:job(key),check:live,save:async(file,report)=>{
    live();
    return libraryFiles.retainGeneratedFiles([file],([snapshot])=>{
      live();
      return [movies.keep(p,walk,sound,snapshot,report,stamp)];
    });
  }});
  live();
  return show();
}
