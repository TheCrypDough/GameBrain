import {StudioError} from '../studio-fields.mjs';
import {board,formats,revision,timeline} from './board.mjs';
import {hash,signatures,renderer} from './manifest.mjs';
import {fontHash} from './fonts.mjs';

export const motionSchema=`
  CREATE TABLE IF NOT EXISTS motion_board (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    parent TEXT UNIQUE REFERENCES motion_board(id), series TEXT NOT NULL REFERENCES motion_board(id),
    version INTEGER NOT NULL, plan TEXT NOT NULL CHECK(json_valid(plan)),
    story TEXT NOT NULL, assets TEXT NOT NULL CHECK(json_valid(assets)), stamp TEXT NOT NULL,
    created TEXT NOT NULL, approved TEXT, UNIQUE(series,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS motion_project ON motion_board(project_id);
  CREATE TABLE IF NOT EXISTS motion_shot (
    series TEXT NOT NULL REFERENCES motion_board(id), fingerprint TEXT NOT NULL,
    board TEXT NOT NULL REFERENCES motion_board(id), number INTEGER NOT NULL,
    format TEXT NOT NULL, frames INTEGER NOT NULL, runtime TEXT NOT NULL,
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id), created TEXT NOT NULL,
    PRIMARY KEY(series,fingerprint)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS motion_film (
    board TEXT NOT NULL REFERENCES motion_board(id), format TEXT NOT NULL, sound TEXT NOT NULL,
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    report TEXT NOT NULL CHECK(json_valid(report)), created TEXT NOT NULL,
    PRIMARY KEY(board,format,sound)
  ) STRICT;
  PRAGMA user_version=124;
`;
const stale=()=>{throw new StudioError('Reopen the latest storyboard and check its approval, scene and pinned work.',409)};
const missing=()=>{throw new StudioError('Open a launch clip in this project.',404)};
const uuid=value=>{
  if(typeof value!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value))
    throw new StudioError('Choose one saved storyboard.');
  return value;
};
const now=()=>new Date().toISOString();
const stamp=(plan,story,assets)=>hash([1,plan,story,assets]);
const shape=s=>typeof s==='string'&&Object.hasOwn(formats,s);
const validRuntime=s=>typeof s==='string'&&/^Chromium [\d.]{1,28}$/.test(s);
const positive=n=>Number.isSafeInteger(n)&&n>0;
const video=file=>{
  if(file.kind!=='video'||file.preview!=='video/mp4'||!positive(file.size)||!/^[a-f\d]{64}$/.test(file.sha256))stale();
};
const row='SELECT * FROM motion_board WHERE project_id=? AND id=?';
const output=`v.asset_id AS assetId,v.id AS versionId,v.id,v.size,v.sha256,v.filename,
  EXISTS(SELECT 1 FROM project_library_version p WHERE p.project_id=? AND p.version_id=v.id) AS pinned`;
export function createMotionStudio(db,write,project,library,lab){
  const images=p=>db.prepare(`SELECT v.id,v.sha256,a.id AS assetId,v.preview,v.label,a.title,v.size,v.rights,v.credit
    FROM project_library_version p JOIN library_version v ON p.version_id=v.id JOIN library_asset a ON a.id=v.asset_id
    WHERE p.project_id=? AND a.kind='image' AND v.preview IN ('image/png','image/jpeg') AND v.size BETWEEN 16 AND 4194304
    ORDER BY p.rowid DESC`).all(p);
  function storySource(p,ref){
    if(!ref)return null;
    const [take,review,...rest]=ref.split('.');
    if(rest.length)stale();
    const approved=lab.approved(p,uuid(take),uuid(review));
    return {id:take,version:approved.version,title:approved.scene.title};
  }
  function pins(p,plan){
    if(!plan.art&&!plan.logo)return {};
    const choices=images(p),assets={};
    for(const key of ['logo','art'])if(plan[key]){
      const selected=choices.find(x=>x.id===plan[key]);
      if(!selected)stale();
      assets[key]={id:selected.id,sha256:selected.sha256};
    }
    return assets;
  }
  const list=p=>db.prepare(`SELECT id,version,created,json_extract(plan,'$.title') AS title,approved
    FROM motion_board b WHERE project_id=? AND NOT EXISTS(SELECT 1 FROM motion_board WHERE parent=b.id)
    ORDER BY rowid DESC`).all(p);
  function open(p,id){
    const r=db.prepare(row).get(p,uuid(id));
    if(!r)missing();
    const plan=JSON.parse(r.plan),assets=JSON.parse(r.assets);
    if(stamp(plan,r.story,assets)!==r.stamp)stale();
    const history=db.prepare('SELECT id,version FROM motion_board WHERE project_id=? AND series=? ORDER BY version DESC').all(p,r.series);
    const current=history[0].id===id;
    const previous=r.parent&&db.prepare(row).get(p,r.parent);
    const changes=previous?revision(JSON.parse(previous.plan),plan):null;
    let available=true,source=null;
    try{
      if(hash(pins(p,plan))!==hash(assets))stale();
      source=storySource(p,r.story);
    }catch(e){if(e instanceof StudioError)available=false;else throw e}
    const films=db.prepare(`SELECT f.format,f.sound,f.created,f.report,${output}
      FROM motion_film f JOIN library_version v ON f.version_id=v.id WHERE f.board=? ORDER BY f.rowid DESC`)
      .all(p,id).map(f=>({...f,report:JSON.parse(f.report)}));
    const shots=db.prepare(`SELECT s.board,s.number,s.format,s.frames,s.runtime,s.created,s.fingerprint,${output}
      FROM motion_shot s JOIN library_version v ON s.version_id=v.id WHERE s.series=? ORDER BY s.rowid`).all(p,r.series);
    return {id,plan,assets,history,current,version:r.version,parent:r.parent,series:r.series,approved:!!r.approved,
      approvedAt:r.approved,stamp:r.stamp,created:r.created,story:r.story,source,available,changes,films,shots};
  }
  function save(p,{id,parent,story,...fields}){
    project(p);
    uuid(id);
    if(typeof story!=='string'||typeof parent!=='string')stale();
    let plan;
    try{plan=board(fields)}catch(e){throw new StudioError(e.message)}
    return write(()=>{
      storySource(p,story);
      const assets=pins(p,plan);
      const identity=stamp(plan,story,assets);
      const old=db.prepare('SELECT project_id,parent,stamp FROM motion_board WHERE id=?').get(id);
      if(old){
        if(old.project_id!==p||old.parent!==(parent||null)||old.stamp!==identity)stale();
        return open(p,id);
      }
      const prior=parent?open(p,parent):null;
      if(prior&&(!prior.current||prior.story!==story))stale();
      if(prior?.stamp===identity)throw new StudioError('Change one detail before saving another version.');
      db.prepare('INSERT INTO motion_board VALUES(?,?,?,?,?,?,?,?,?,?,NULL)').run(
        id,p,parent||null,prior?.series||id,(prior?.version||0)+1,JSON.stringify(plan),story,JSON.stringify(assets),identity,now());
      return open(p,id);
    });
  }
  function approve(p,id,fields){
    if(['rights','number','storyboard'].some(k=>fields[k]!=='yes'))
      throw new StudioError('Check the three shots, the number and the right to use the artwork.');
    return write(()=>{
      const saved=open(p,id);
      if(!saved.available||!saved.current||saved.stamp!==fields.stamp)stale();
      if(!saved.approved)db.prepare('UPDATE motion_board SET approved=? WHERE id=?').run(now(),id);
      return open(p,id);
    });
  }
  function approved(p,id,stamp){
    const saved=open(p,id);
    if(!saved.current||!saved.available||!saved.approved||saved.stamp!==stamp)stale();
    return saved;
  }
  function findShot(saved,format,runtime,number){
    if(!shape(format)||!validRuntime(runtime)||!Number.isInteger(number)||number<1||number>3)stale();
    const fingerprint=signatures(saved,format,runtime)[number-1];
    const before=saved.shots.find(s=>s.fingerprint===fingerprint);
    if(before&&!before.pinned)throw new StudioError('Pin the completed shot again before continuing.',409);
    return before;
  }
  function checkpoint(p,id,stamp,{number,format,runtime,fingerprint,frames},file){
    return write(()=>{
      const saved=approved(p,id,stamp);
      const before=findShot(saved,format,runtime,number);
      if(before)return before;
      const shot=timeline(saved.plan)[number-1];
      if(fingerprint!==signatures(saved,format,runtime)[number-1]||frames!==shot.end-shot.start)stale();
      video(file);
      const pin=library.saveMotionFilm(p,saved.plan.title,saved.version,format+' · '+shot.name,file);
      db.prepare('INSERT INTO motion_shot VALUES(?,?,?,?,?,?,?,?,?)')
        .run(saved.series,fingerprint,id,number,format,frames,runtime,pin.versionId,now());
      return findShot(open(p,id),format,runtime,number);
    });
  }
  function complete(p,id,stamp,report,file){
    return write(()=>{
      const saved=approved(p,id,stamp);
      const {format,sound,frames,runtime}=report;
      if(!shape(format)||!['silent','mix'].includes(sound)||!validRuntime(runtime))stale();
      const before=saved.films.find(f=>f.format===format&&f.sound===sound);
      if(before)return before;
      const [width,height]=formats[format];
      video(file);
      if(report.version!==1||report.approvedAt!==saved.approvedAt||report.stamp!==stamp||report.closed!==true||
        report.bytes!==file.size||report.fontHash!==fontHash||report.renderer!==renderer||report.width!==width||
        report.height!==height||frames!==timeline(saved.plan)[2].end||report.fps!==24||
        !positive(report.budget)||!positive(report.elapsed)||report.elapsed>report.budget||
        report.status!=='verified'||!Array.isArray(report.shots)||report.shots.length!==3)stale();
      for(const [i,item] of report.shots.entries()){
        const shot=findShot(saved,format,runtime,i+1);
        if(!shot||item.number!==i+1||item.input!==shot.fingerprint||item.sha256!==shot.sha256||
          item.versionId!==shot.versionId||shot.format!==format||shot.runtime!==runtime||shot.frames!==item.frames||
          typeof item.reused!=='boolean')stale();
      }
      const pin=library.saveMotionFilm(p,saved.plan.title,saved.version,format+' · '+(sound==='mix'?'Sound':'Silent'),file);
      db.prepare('INSERT INTO motion_film VALUES(?,?,?,?,?,?)').run(id,format,sound,pin.versionId,JSON.stringify(report),now());
      return pin;
    });
  }
  return {open,save,approve,approved,list,images,storySource,findShot,checkpoint,complete};
}

// A saved print keeps its approved 24 fps boundaries for the recording editor,
// even after the creator has moved on to another version of the board.
export function motionFrames(db,p,version){
  const r=db.prepare(`SELECT b.plan,b.story,b.assets,b.stamp,f.report FROM motion_film f
    JOIN motion_board b ON b.id=f.board WHERE b.project_id=? AND f.version_id=? AND b.approved IS NOT NULL`).get(p,version);
  if(!r)return null;
  const plan=JSON.parse(r.plan),report=JSON.parse(r.report);
  if(stamp(plan,r.story,JSON.parse(r.assets))!==r.stamp||report.stamp!==r.stamp||report.fps!==24||
    report.frames!==timeline(plan)[2].end)return null;
  return timeline(plan).map(s=>s.start);
}
