import {StudioError} from '../studio-fields.mjs';
import {streetFilm,streetStamp} from './film.mjs';

export const streetFilmSchema=`
  CREATE TABLE IF NOT EXISTS street_film (
    street TEXT PRIMARY KEY REFERENCES street_set(id),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    digest TEXT NOT NULL,
    report TEXT NOT NULL CHECK(json_valid(report)),
    board TEXT UNIQUE REFERENCES storyboard(id), board_version INTEGER,
    FOREIGN KEY(board,board_version) REFERENCES storyboard_version(storyboard_id,version)
  ) STRICT;
  PRAGMA user_version=134;
`;

const changed=()=>new StudioError('The street or its movie changed. Reopen the saved street.',409);
function verified(plan,report,size) {
  return report&&report.version===1&&report.status==='verified'&&report.closed===true&&
    report.stamp===streetStamp(plan)&&report.frames===plan.frames&&report.fps===plan.fps&&
    report.branch===plan.branch&&Number.isSafeInteger(report.bytes)&&report.bytes>0&&report.bytes===size&&
    typeof report.runtime==='string'&&/^Chromium [\d.]{1,28}$/u.test(report.runtime)&&
    Number.isSafeInteger(report.elapsed)&&report.elapsed>0&&Number.isSafeInteger(report.budget)&&report.budget>0;
}

export function streetFrames(db,p,id){
  const found=db.prepare(`SELECT s.recipe,s.digest,f.digest AS from_digest,f.report,v.size FROM street_film f
    JOIN street_set s ON f.street=s.id JOIN library_version v ON v.id=f.version_id
    WHERE s.project_id=? AND f.version_id=?`).get(p,id);
  if(!found||found.digest!==found.from_digest)return null;
  const plan=streetFilm({config:JSON.parse(found.recipe)});
  return verified(plan,JSON.parse(found.report),found.size)?plan.shots.map(s=>s.start):null;
}

const directions=[
  'Descend through the gate until the market fills the frame.',
  'Move beneath the flags, staying close to the paving. Keep the far end in view.',
  'Rise with the lane and stay on the curve as the last stalls pass.',
  'Lift above the quay and hold the tower against the water.'
];
const cues=[
  'Begin the score as the camera descends.',
  'Keep the pulse moving under the flags.',
  'Check the pace at the crest. Leave space for the reveal.',
  'Let the beacon take the last note.'
];

export function streetMovies(db,write,streets,boards,library) {
  const stored=db.prepare(`SELECT f.report,f.digest,f.board,f.board_version AS boardVersion,v.size,v.id,v.asset_id,v.sha256,
    pin.version_id IS NOT NULL AS pinned FROM street_film f JOIN library_version v ON v.id=f.version_id
    LEFT JOIN project_library_version pin ON pin.project_id=? AND pin.version_id=v.id WHERE f.street=?`);
  function open(p,id,digest) {
    const take=streets.open(p,id);
    if(!take.checks.clear||take.digest!==digest)throw changed();
    const prior=stored.get(p,id);
    const plan=streetFilm(take);
    if(!prior)return {take,plan,movie:null};
    const report=JSON.parse(prior.report);
    if(prior.digest!==digest||!verified(plan,report,prior.size))throw changed();
    return {take,plan,movie:{...prior,report}};
  }
  function save(p,id,digest,file,receipt) {
    return write(()=>{
      const {take,plan,movie}=open(p,id,digest);
      if(movie)return {versionId:movie.id,assetId:movie.asset_id};
      if(file.filename!=='street-film.mp4'||file.kind!=='video'||file.preview!=='video/mp4'||
        !verified(plan,receipt,file.size))throw changed();
      const {version,status,closed,stamp,frames,fps,branch,bytes,runtime,elapsed,budget}=receipt;
      const record=JSON.stringify({version,status,closed,stamp,frames,fps,branch,bytes,runtime,elapsed,budget});
      const result=library.saveStreetMovie(p,take.config.name,take.version,file);
      db.prepare('INSERT INTO street_film VALUES (?,?,?,?,NULL,NULL)').run(id,result.versionId,digest,record);
      return result;
    });
  }
  function place(p,id,digest,source) {
    return write(()=>{
      const {take,plan,movie}=open(p,id,digest);
      if(!movie||movie.id!==source||!movie.pinned)throw changed();
      if(movie.board)return {id:movie.board,version:movie.boardVersion};
      const fields={title:take.config.name,format:'landscape',intent:'Follow the road through the market. Give the lighthouse room to come into view.'};
      const shots=plan.shots.map(({start,end,name},i)=>({
        title:name,picture:directions[i],notes:'Frames '+start+'–'+(end-1)+' · 24 fps · '+cues[i]
      }));
      const board=boards.fromBeat(p,fields,shots);
      const ms=frame=>Math.round(1000*frame/plan.fps);
      const trims=plan.shots.map(s=>({start:ms(s.start),end:ms(s.end)}));
      const version=boards.placeStoryFilm(p,board,movie.id,trims);
      db.prepare('UPDATE street_film SET board=?,board_version=? WHERE street=?').run(board,version,id);
      return {id:board,version};
    });
  }
  function origin(p,board){
    return db.prepare(`SELECT f.street,s.version FROM street_film f JOIN street_set s ON s.id=f.street WHERE s.project_id=? AND f.board=?`).get(p,board);
  }
  return {open,save,place,origin};
}
