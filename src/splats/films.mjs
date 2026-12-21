import { StudioError } from '../studio-fields.mjs';
import { attest,stamp } from './delivery.mjs';

export const splatFilmSchema=`
  CREATE TABLE IF NOT EXISTS splat_film (
    walk TEXT PRIMARY KEY REFERENCES splat_walk(id),
    review TEXT NOT NULL REFERENCES splat_review(id),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    record TEXT NOT NULL CHECK(json_valid(record)), digest TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version=138;
`;
const stale=()=>new StudioError('The picture, review or recording changed. Reopen this pass and check its source.',409);
const identity=(walk,review,id,sha,record)=>stamp([walk.digest,review,id,sha,record]);
function verify(take,bytes,report){
  if(report?.version!==1||report.status!=='verified'||report.closed!==true||report.branch!=='splat'||
    report.fps!==24||report.frames!==take.report.frames||report.bytes!==bytes||!Number.isSafeInteger(bytes)||bytes<1||
    !/^Chromium [\d.]{1,28}$/u.test(report.runtime)||!/^[a-f0-9]{64}$/u.test(report.stamp)||
    ![report.elapsed,report.budget].every(v=>Number.isSafeInteger(v)&&v>0))throw stale();
}
export function splatFilms(db,write,captures,library){
  function approved(p,id,review,digest){
    const take=captures.open(p,id),latest=captures.notes(p,id)[0];
    if(take.digest!==digest||latest?.decision!=='approve'||latest.id!==review)throw stale();
    const {pin}=captures.source(p,take.key,take.stamp);
    return {take,pin};
  }
  function open(p,id){
    const take=captures.open(p,id);
    const row=db.prepare(`SELECT f.record,f.digest,f.review,v.id,v.asset_id,v.sha256,v.size,v.filename,v.preview,
      p.version_id IS NOT NULL AS pinned FROM splat_film f JOIN library_version v ON v.id=f.version_id
      LEFT JOIN project_library_version p ON p.version_id=f.version_id AND p.project_id=? WHERE f.walk=?`).get(p,id);
    if(!row)return null;
    const {report,mix,audio}=JSON.parse(row.record);
    if(identity(take,row.review,row.id,row.sha256,row.record)!==row.digest)throw stale();
    verify(take,row.size,report);
    return {...row,report,mix,audio};
  }
  function save(p,id,{review,digest},plan,file,report){
    return write(()=>{
      const {take,pin}=approved(p,id,review,digest);
      const proof=attest(plan,{digest,review});
      const existing=open(p,id);
      if(existing){
        if(existing.review!==review||existing.audio!==proof.audio)throw stale();
        return {assetId:existing.asset_id,versionId:existing.id};
      }
      verify(take,file.size,report);
      if(proof.stamp!==report.stamp||file.filename!=='splat-film.mp4'||file.kind!=='video'||file.preview!=='video/mp4')throw stale();
      const {version,status,closed,runtime,budget,elapsed,stamp,frames,fps,branch,bytes}=report;
      const record=JSON.stringify({mix:proof.mix,audio:proof.audio,
        report:{version,status,closed,runtime,budget,elapsed,stamp,frames,fps,branch,bytes}});
      const saved=library.saveSplatFilm(p,take,pin,file);
      db.prepare('INSERT INTO splat_film VALUES(?,?,?,?,?)').run(id,review,saved.versionId,record,
        identity(take,review,saved.versionId,file.sha256,record));
      return saved;
    });
  }
  return {open,approved,save};
}
