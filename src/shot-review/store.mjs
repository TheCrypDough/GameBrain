import {StudioError} from '../studio-fields.mjs';
import {filmPlan,filmStamp} from '../story-lab/film.mjs';
import {routeFrames} from '../story-lab/route-film.mjs';
import {streetFrames} from '../street/movie-store.mjs';
import {motionFrames} from '../motion/store.mjs';
import {manualMarks,limits,cutProposal} from './plan.mjs';

export const shotReviewSchema=`
  CREATE TABLE IF NOT EXISTS recording_shots (
    id TEXT PRIMARY KEY, edit TEXT NOT NULL REFERENCES recording_edit(id),
    params TEXT NOT NULL, report TEXT NOT NULL CHECK(json_valid(report)), created TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS recording_shots_by_edit ON recording_shots(edit);
  CREATE TABLE IF NOT EXISTS recording_shot_note (
    id TEXT PRIMARY KEY, scan TEXT NOT NULL REFERENCES recording_shots(id),
    frame INTEGER NOT NULL, prior TEXT REFERENCES recording_shot_note(id),
    camera TEXT NOT NULL, transition TEXT NOT NULL, note TEXT NOT NULL, created TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS recording_notes_by_shot ON recording_shot_note(scan,frame);
  CREATE TABLE IF NOT EXISTS recording_shot_copy (
    copy TEXT PRIMARY KEY REFERENCES recording_copy(family), scan TEXT NOT NULL REFERENCES recording_shots(id),
    frame INTEGER NOT NULL, side TEXT NOT NULL, frames INTEGER NOT NULL, created TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS recording_copies_by_shot ON recording_shot_copy(scan);
  PRAGMA user_version=123;
`;

const uuid=test=>{
  if(typeof test!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(test))
    throw new StudioError('Open the shot review again.');
  return test;
};
const disagree=()=>{throw new StudioError('The review changed. Reopen the latest saved page.',409)};
const missing=()=>{throw new StudioError('Open a shot review in this edit.',404)};
const now=()=>new Date().toISOString();
const frame=s=>typeof s==='string'&&/^(0|[1-9]\d{0,5})$/.test(s)?Number(s):NaN;
function plain(text,max){
  if(typeof text!=='string'||!text.trim()||text.length>max||!text.isWellFormed()||/[\x00-\x1f\x7f]/u.test(text))
    throw new StudioError('Add the direction on one line, up to '+max+' characters.');
  return text.trim();
}
const metadata=`SELECT s.id,s.edit,s.created,s.params FROM recording_shots s
  JOIN recording_edit e ON e.id=s.edit WHERE e.project_id=? AND s.edit=?`;

export function shotReviews(db,write,{ready,open,insert}){
  function history(p,edit){
    return db.prepare(metadata+' ORDER BY s.rowid DESC').all(p,edit).map(s=>({...s,...JSON.parse(s.params)}));
  }
  function find(p,edit,id){
    if(!db.prepare(metadata+' AND s.id=?').get(p,edit,uuid(id)))missing();
    const item=db.prepare('SELECT * FROM recording_shots WHERE id=?').get(id);
    const notes=db.prepare('SELECT * FROM recording_shot_note WHERE scan=? ORDER BY rowid DESC').all(id);
    const copies=db.prepare('SELECT * FROM recording_shot_copy WHERE scan=? ORDER BY rowid DESC').all(id);
    return {...item,...JSON.parse(item.params),report:JSON.parse(item.report),notes,copies};
  }
  function sourcePlan(p,saved){
    if(saved.edit.plan.fps!==24)return null;
    const record=db.prepare(`SELECT t.content,f.report,l.stage FROM beat_film f JOIN beat_take t ON t.id=f.take
      LEFT JOIN beat_location l ON l.take=t.id
      WHERE t.project_id=? AND f.version_id=?`).get(p,saved.sources.main.id);
    if(!record)return routeFrames(db,p,saved.sources.main.id)??motionFrames(db,p,saved.sources.main.id)??streetFrames(db,p,saved.sources.main.id);
    const plan=filmPlan(JSON.parse(record.content),record.stage&&{set:JSON.parse(record.stage)});
    if(filmStamp(plan)!==JSON.parse(record.report).stamp)return null;
    return plan.shots.map(s=>s.start);
  }
  function prepare(p,edit,{id,stamp,from,to,mode,marks}){
    uuid(id);
    const saved=ready(p,edit,stamp);
    const window=limits(saved.edit.plan,from,to);
    let cuts=null;
    if(mode==='manual')cuts=manualMarks(marks,window);
    else if(mode==='plan'){
      const frames=sourcePlan(p,saved);
      if(!frames)throw new StudioError('Use a Story lab film, street film or launch clip at 24 fps for planned boundaries.');
      cuts=frames.filter(frame=>frame>window.from&&frame<window.to).map(frame=>({frame,basis:'Film plan'}));
    }else if(mode!=='measure')throw new StudioError('Choose a way to find the cuts.');
    const params=JSON.stringify({...window,mode,cuts,stamp});
    const existing=db.prepare('SELECT edit,params FROM recording_shots WHERE id=?').get(id);
    if(existing&&(existing.edit!==edit||existing.params!==params))disagree();
    return {id,params,window,existing:!!existing,cuts,file:saved.sources.main};
  }
  function save(p,edit,fields,report){
    return write(()=>{
      const {id,params,window,existing}=prepare(p,edit,fields);
      if(!existing){
        if(report.from!==window.from||report.to!==window.to||report.fps!==window.fps||
          !report.rows.length||report.rows[0].from!==window.from||report.rows.at(-1).to!==window.to)disagree();
        db.prepare('INSERT INTO recording_shots VALUES(?,?,?,?,?)').run(id,edit,params,JSON.stringify(report),now());
      }
      return find(p,edit,id);
    });
  }
  function active(p,edit,id,stamp){
    const saved=ready(p,edit,stamp),scan=find(p,edit,id);
    if(scan.stamp!==stamp)disagree();
    return {saved,scan};
  }
  function direct(p,edit,id,data){
    return write(()=>{
      const {scan}=active(p,edit,id,data.stamp);
      const key=uuid(data.id),index=frame(data.frame),prior=data.prior?uuid(data.prior):null;
      if(!scan.report.rows.some(row=>row.from===index))missing();
      const camera=plain(data.camera,80),transition=plain(data.transition,56),note=plain(data.note,320);
      const previous=db.prepare('SELECT * FROM recording_shot_note WHERE id=?').get(key);
      if(previous){
        if(previous.scan!==id||previous.frame!==index||previous.camera!==camera||previous.prior!==prior||
          previous.transition!==transition||previous.note!==note)disagree();
        return previous;
      }
      if((scan.notes.find(r=>r.frame===index)?.id??null)!==prior)disagree();
      db.prepare('INSERT INTO recording_shot_note VALUES(?,?,?,?,?,?,?,?)')
        .run(key,id,index,prior,camera,transition,note,now());
      return db.prepare('SELECT * FROM recording_shot_note WHERE id=?').get(key);
    });
  }
  function comparison(p,edit,id,data){
    const {saved,scan}=active(p,edit,id,data.stamp);
    const index=frame(data.frame);
    const {from,to}=cutProposal(saved.edit,scan.report,index,data.side,frame(data.count));
    return {prepared:{window:{from:scan.from,to:scan.to,fps:scan.fps},file:saved.sources.main},
      compare:{frame:index,from,to}};
  }
  function duplicate(p,edit,id,data){
    return write(()=>{
      const {saved,scan}=active(p,edit,id,data.stamp);
      if(data.review!=='trim')throw new StudioError('Review the affected speech and sound before saving.');
      const key=uuid(data.id),index=frame(data.frame),side=data.side,count=frame(data.count);
      const proposal=cutProposal(saved.edit,scan.report,index,side,count);
      const earlier=db.prepare('SELECT * FROM recording_shot_copy WHERE copy=?').get(key);
      if(earlier){
        if(earlier.scan!==id||earlier.frame!==index||earlier.side!==side||earlier.frames!==count)disagree();
        return open(p,key);
      }
      if(db.prepare('SELECT 1 FROM recording_edit WHERE id=?').get(key))disagree();
      const copy=insert(p,{...proposal.plan,id:key,copyOf:edit});
      db.prepare('INSERT INTO recording_shot_copy VALUES(?,?,?,?,?,?)').run(key,id,index,side,count,now());
      return copy;
    });
  }
  function origin(p,saved){
    if(!saved.origin_id)return null;
    const record=db.prepare('SELECT * FROM recording_shot_copy WHERE copy=?').get(saved.id);
    if(!record)return null;
    const scan=find(p,saved.origin_id,record.scan);
    const source=open(p,saved.origin_id);
    const proposal=cutProposal(source.edit,scan.report,record.frame,record.side,record.frames);
    return {...record,edit:source.id,from:proposal.from,to:proposal.to};
  }
  function owner(p,id){
    const item=db.prepare(`SELECT s.edit FROM recording_shots s JOIN recording_edit e ON s.edit=e.id
      WHERE e.project_id=? AND s.id=?`).get(p,uuid(id));
    if(!item)missing();
    return item.edit;
  }
  return {comparison,owner,sourcePlan,prepare,save,find,active,direct,duplicate,origin,history};
}
