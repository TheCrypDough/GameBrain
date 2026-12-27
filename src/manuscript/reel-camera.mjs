import {StudioError} from '../studio-fields.mjs';
import {filmPlan,filmStamp} from '../story-lab/film.mjs';

// A review points to one immutable take and its passage. Reuse the same
// range across shots, without ever reusing a different approval or take.
export const reelCameraSchema=`
  CREATE TABLE IF NOT EXISTS chapter_camera (
    version_id TEXT PRIMARY KEY REFERENCES library_version(id),
    review TEXT NOT NULL REFERENCES beat_review(id),
    first INTEGER NOT NULL CHECK(first>=0), frames INTEGER NOT NULL CHECK(frames BETWEEN 1 AND 1440),
    stamp TEXT NOT NULL, report TEXT NOT NULL CHECK(json_valid(report))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS chapter_camera_range ON chapter_camera(review,first,frames,stamp);
  PRAGMA user_version=164;
`;

const conflict=()=>{throw new StudioError('Reopen the board and check the approved game scene for this passage.',409)};
const staged=take=>take.location?.set||take.scene.style==='door';
const same=(source,pin)=>source&&!source.standalone&&!source.changed&&pin&&!pin.changed&&
  ['revision','decision','start','end'].every(k=>source[k]===pin[k]);
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const positive=n=>Number.isSafeInteger(n)&&n>0;

function cleanPlan(take){
  const plan=filmPlan(take.scene,take.location);
  // Dialogue, reminders, prose, scene title and the other outcome stay
  // outside the offline camera. Only the approved film route is drawn.
  return {...plan,clean:true,shots:plan.shots.map(({stage,start,end})=>({stage,start,end}))};
}
function verify({plan,stamp,range},file,report){
  if(!report||Object.keys(report).length!==13||report.version!==1||report.status!=='verified'||report.closed!==true||
    report.stamp!==stamp||report.start!==range.start||report.end!==range.end||report.frames!==range.total||
    report.fps!==24||report.branch!==plan.branch||report.bytes!==file.size||!positive(report.elapsed)||
    !positive(report.budget)||typeof report.runtime!=='string'||!/^Chromium [\d.]{1,28}$/u.test(report.runtime)||file.filename!=='camera.mp4'||
    !positive(file.size)||file.size>=256*1024*1024||!/^[a-f0-9]{64}$/u.test(file.sha256)||
    file.kind!=='video'||file.preview!=='video/mp4')conflict();
}

export function createReelCamera(db,write,films,lab,library){
  function choices(p,source){
    if(source.standalone||source.changed)return [];
    const candidates=db.prepare(`SELECT t.id FROM beat_take t JOIN beat_passage b ON b.take=t.id
      WHERE t.project_id=? AND b.decision=? AND b.start=? AND b.end=?
      AND t.version=(SELECT max(version) FROM beat_take WHERE story=t.story) ORDER BY t.rowid DESC`)
      .all(p,source.decision,source.start,source.end);
    const list=[];
    for(const {id} of candidates){
      const take=lab.open(p,id);
      if(!staged(take)||!same(source,take.passage))continue;
      const {title}=take.scene;
      const row={id,title,version:take.version};
      if(take.status==='approved'&&!take.checks.blocks.length){
        const {frames,shots,branch}=cleanPlan(take);
        Object.assign(row,{review:take.reviews[0].id,frames,marks:shots.map(s=>s.start),branch});
      }
      list.push(row);
    }
    return list;
  }
  function approved(p,id,{take:key,review}){
    if(!uuid.test(key)||!uuid.test(review))throw new StudioError('Choose an approved scene.');
    const source=films.origin(p,id,1),take=lab.approved(p,key,review);
    if(!same(source,take.passage)||!staged(take))conflict();
    return {plan:cleanPlan(take),source,take};
  }
  function view(p,id,fields){
    return approved(p,id,fields).plan;
  }
  function plan(p,id,fields){
    const {review,shot,from}=fields;
    if(!/^[123]$/u.test(shot)||!/^(?:0|[1-9]\d{0,3})$/u.test(from))
      throw new StudioError('Choose one shot and a whole start frame.');
    const {plan,source,take}=approved(p,id,fields);
    const start=Number(from),total=source.frames[Number(shot)-1],end=start+total;
    if(end>plan.frames)throw new StudioError('This shot runs past the scene. Choose an earlier frame or a shorter shot.');
    return {plan,stamp:filmStamp(plan),review,range:{start,end,offset:0,total},title:take.scene.title,version:take.version};
  }
  function find(p,{review,range,stamp}){
    return db.prepare(`SELECT c.version_id AS versionId,v.asset_id AS assetId,a.title,v.label,v.size,v.sha256
      FROM chapter_camera c JOIN library_version v ON c.version_id=v.id JOIN library_asset a ON v.asset_id=a.id
      JOIN project_library_version l ON l.version_id=v.id JOIN beat_review r ON r.id=c.review
      JOIN beat_take t ON t.id=r.take AND t.project_id=l.project_id
      WHERE l.project_id=? AND c.review=? AND c.first=? AND c.frames=? AND c.stamp=? ORDER BY c.rowid DESC LIMIT 1`)
      .get(p,review,range.start,range.total,stamp);
  }
  function save(p,id,fields,file,report){
    return write(()=>{
      const job=plan(p,id,fields);
      verify(job,file,report);
      const prior=find(p,job);
      if(prior)return {...prior,reused:true};
      const {review,range,stamp}=job;
      const pin=library.saveChapterCamera(p,job,file);
      db.prepare('INSERT INTO chapter_camera VALUES (?,?,?,?,?,?)')
        .run(pin.versionId,review,range.start,range.total,stamp,JSON.stringify(report));
      return {...pin,reused:false};
    });
  }
  function clips(p){
    const rows=db.prepare(`SELECT c.version_id,c.frames FROM chapter_camera c JOIN project_library_version l
      ON l.version_id=c.version_id WHERE l.project_id=?`).all(p);
    return new Map(rows.map(row=>[row.version_id,row.frames]));
  }
  return {choices,view,plan,find,save,clips};
}
