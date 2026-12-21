import { StudioError } from '../studio-fields.mjs';
import { hash } from './scene.mjs';
import { acceptPlan } from './delivery.mjs';

export const scoutFilmSchema=`
  CREATE TABLE IF NOT EXISTS scout_film (
    scout TEXT PRIMARY KEY REFERENCES location_scout(id),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    report TEXT NOT NULL CHECK(json_valid(report)),
    credits TEXT NOT NULL CHECK(json_valid(credits)),
    stamp TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version=136;
`;

const changed=()=>new StudioError('The film or its source route changed. Reopen the saved version and check its pins.',409);
const identity=(take,id,sha,report,credits)=>hash([take.digest,id,sha,report,credits]);
function proof(take,report,size) {
  return report?.version===1 && report.status==='verified' && report.branch==='scout' &&
    report.closed===true && report.frames===take.report.frames && report.fps===24 &&
    /^[a-f0-9]{64}$/u.test(report.stamp) && report.bytes===size && Number.isSafeInteger(size) && size>0 &&
    /^Chromium [\d.]{1,28}$/u.test(report.runtime) && Number.isSafeInteger(report.budget) && report.budget>0 &&
    Number.isSafeInteger(report.elapsed) && report.elapsed>0;
}

export function scoutFilms(db,write,scouts,library) {
  const select=db.prepare(`SELECT f.report,f.credits,f.stamp,v.id,v.asset_id,v.sha256,v.size,
    v.filename,v.preview,p.version_id IS NOT NULL AS pinned FROM scout_film f
    JOIN library_version v ON v.id=f.version_id
    LEFT JOIN project_library_version p ON p.version_id=v.id AND p.project_id=? WHERE f.scout=?`);
  function open(p,id,digest) {
    const take=scouts.open(p,id);
    if(take.digest!==digest || take.report.blocked)throw changed();
    const row=select.get(p,id);
    if(!row)return null;
    const report=JSON.parse(row.report);
    if(identity(take,row.id,row.sha256,row.report,row.credits)!==row.stamp||!proof(take,report,row.size))throw changed();
    return {...row,report,credits:JSON.parse(row.credits)};
  }
  function save(p,id,digest,plan,credits,file,report) {
    return write(()=>{
      const existing=open(p,id,digest);
      if(existing)return {versionId:existing.id,assetId:existing.asset_id};
      const take=scouts.open(p,id);
      scouts.input(p,take.key,take.stamp);
      if(!acceptPlan(plan,take,credits)||report?.stamp!==hash(plan)||!proof(take,report,file.size)||
        file.filename!=='scout-film.mp4'||file.kind!=='video'||file.preview!=='video/mp4')throw changed();
      const {version,status,closed,frames,fps,stamp,branch,runtime,bytes,budget,elapsed}=report;
      const record=JSON.stringify({version,status,closed,frames,fps,stamp,branch,runtime,bytes,budget,elapsed});
      const attribution=JSON.stringify(credits.map(({credit,rights})=>({credit,rights})));
      const pin=library.saveScoutMovie(p,take,credits,file);
      db.prepare('INSERT INTO scout_film VALUES (?,?,?,?,?)').run(id,pin.versionId,record,
        attribution,identity(take,pin.versionId,file.sha256,record,attribution));
      return pin;
    });
  }
  return {open,save};
}
