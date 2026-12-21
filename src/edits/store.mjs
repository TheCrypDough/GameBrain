import { createHash,randomUUID } from 'node:crypto';
import { StudioError,required,choice } from '../studio-fields.mjs';
import { shotReviews } from '../shot-review/store.mjs';
import { compileEdit,changedRanges,suggestWindows,clockAt } from './timeline.mjs';

export const recordingEditSchema=`
  CREATE TABLE IF NOT EXISTS recording_edit (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    family TEXT NOT NULL REFERENCES recording_edit(id),
    parent TEXT REFERENCES recording_edit(id),
    version INTEGER NOT NULL CHECK(version>=1),
    plan TEXT NOT NULL CHECK(json_valid(plan)),
    stamp TEXT NOT NULL,
    saved TEXT NOT NULL,
    UNIQUE(family,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS recording_edits ON recording_edit(project_id,family);
  CREATE TABLE IF NOT EXISTS recording_source (
    edit_id TEXT NOT NULL REFERENCES recording_edit(id),
    role TEXT NOT NULL CHECK(role IN ('main','screen','mic','bed')),
    version_id TEXT NOT NULL REFERENCES library_version(id),
    PRIMARY KEY(edit_id,role)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS recording_print (
    edit_id TEXT PRIMARY KEY REFERENCES recording_edit(id),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    saved TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS recording_cut (
    edit_id TEXT PRIMARY KEY REFERENCES recording_print(edit_id),
    cut_id TEXT NOT NULL UNIQUE REFERENCES content_cut(id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS recording_discussion (
    brief_id TEXT UNIQUE REFERENCES project_brief(id),
    mission_id TEXT UNIQUE REFERENCES mission(id),
    edit_id TEXT NOT NULL REFERENCES recording_edit(id),
    CHECK((brief_id IS NULL) <> (mission_id IS NULL))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS recording_copy (
    family TEXT PRIMARY KEY REFERENCES recording_edit(id),
    origin_id TEXT NOT NULL REFERENCES recording_edit(id),
    candidate INTEGER CHECK(candidate BETWEEN 1 AND 3),
    UNIQUE(origin_id,candidate)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS recording_choice (
    id TEXT PRIMARY KEY,
    edit_id TEXT NOT NULL REFERENCES recording_print(edit_id),
    before_id TEXT NOT NULL REFERENCES recording_print(edit_id),
    start INTEGER NOT NULL,
    end INTEGER NOT NULL,
    kind TEXT NOT NULL,
    choice TEXT NOT NULL CHECK(choice IN ('A','B','retry')),
    reason TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version=116;
`;

const idTest=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u;
const error=(note,status=409)=>{throw new StudioError(note,status)};
const key=v=>typeof v==='string'&&idTest.test(v)?v:error('Reopen the video edit.',400);
const pins=`SELECT a.title,a.kind,v.id AS version_id,v.id,v.asset_id,v.label,v.preview,v.filename,
    v.sha256,v.size,v.credit,v.rights,p.project_id IS NOT NULL AS pinned FROM library_version v
    JOIN library_asset a ON a.id=v.asset_id LEFT JOIN project_library_version p ON p.version_id=v.id AND p.project_id=?`;
const accepts={main:['video/mp4','video/webm'],mic:['audio/mpeg','audio/wav']};
const tracks=['main','screen','mic','bed'];
const data=`e.id,e.family,e.parent,e.version,e.stamp,e.saved,e.plan->>'$.title' AS title,r.version_id AS print_id,b.origin_id,b.candidate`;
const projection=`FROM recording_edit e LEFT JOIN recording_print r ON r.edit_id=e.id LEFT JOIN recording_copy b ON b.family=e.family`;
const digest=(plan,sources)=>createHash('sha256').update(JSON.stringify([
  plan,...tracks.map(k=>sources[k]&&[sources[k].sha256,sources[k].size,sources[k].preview])])).digest('hex');
function compile(input){
  try{return compileEdit(input)}
  catch(e){throw new StudioError(e instanceof TypeError?'Choose a valid edit.':e.message)}
}
export function parseCue(value,ranges){
  if(typeof value!=='string'||!/^(0|[1-9][0-9]{0,5})$/u.test(value))error('Choose a whole source frame.',400);
  const frame=Number(value),range=ranges.find(r=>r.from<=frame&&frame<r.to);
  if(!range)error('Choose a frame inside the changed source range.',400);
  return {frame,range:range.from+'-'+range.to};
}

export function recordingEdits(db,write,project,saveVersion,pinVersion){
  function source(projectId,id){
    const match=db.prepare(pins+' WHERE v.id=?').get(projectId,id);
    if(!match?.pinned)error('Pin that recording in this project first.');
    return match;
  }
  function selected(projectId,plan){
    const sources={};
    for(const role of tracks)if(plan[role]){
      const file=source(projectId,plan[role]);
      const video=role==='main'||role==='screen';
      if(!accepts[video?'main':'mic'].includes(file.preview)||file.kind!==(video?'video':'audio'))
        error('Choose pinned MP4 or WebM video and WAV or MP3 sound.');
      sources[role]=file;
    }
    return sources;
  }
  function open(projectId,id){
    const row=db.prepare(`SELECT ${data},e.plan,r.receipt,c.cut_id ${projection} LEFT JOIN recording_cut c ON c.edit_id=e.id
      WHERE e.project_id=? AND e.id=?`).get(projectId,key(id));
    if(!row)error('Recording edit not found.',404);
    const {plan,receipt,...entry}=row;
    const edit=compile(JSON.parse(plan));
    const all=db.prepare(`${pins} JOIN recording_source s ON s.version_id=v.id WHERE s.edit_id=?`).all(projectId,id);
    const sources={};
    for(const role of tracks)if(edit.plan[role])sources[role]=all.find(file=>file.id===edit.plan[role]);
    if(digest(edit.plan,sources)!==entry.stamp)error('The saved sources or timing changed. Check your backup.');
    const output=entry.print_id?db.prepare(pins+' WHERE v.id=?').get(projectId,entry.print_id):null;
    return {...entry,edit,sources,output,receipt:receipt&&JSON.parse(receipt)};
  }
  function ready(projectId,id,stamp){
    const saved=open(projectId,id);
    if(saved.stamp!==stamp||Object.values(saved.sources).some(f=>!f.pinned))
      error('Open the exact edit and pin all its original sources.');
    return saved;
  }
  function insert(projectId,fields,candidate=null) {
      project(projectId);
      const id=key(fields?.id),parent=fields.parent?key(fields.parent):null;
      const origin=fields.copyOf?key(fields.copyOf):null;
      if(parent&&origin)error('Choose a revision or a separate copy.');
      const {plan}=compile(fields);
      const sources=selected(projectId,plan),stamp=digest(plan,sources);
      const existing=db.prepare('SELECT e.project_id,e.parent,e.stamp,b.origin_id FROM recording_edit e LEFT JOIN recording_copy b ON b.family=e.id WHERE e.id=?').get(id);
      if(existing){
        if(existing.stamp!==stamp||existing.parent!==parent||existing.origin_id!==origin||existing.project_id!==projectId)
          error('Open the saved edit before making another change.');
        return open(projectId,id);
      }
      const previous=(parent||origin)&&open(projectId,parent||origin);
      if(previous){
        if(previous.edit.plan.main!==plan.main||previous.edit.plan.fps!==plan.fps)
          error('Keep the original recording and clock. Start a new edit to use another.');
        if(parent&&db.prepare('SELECT 1 FROM recording_edit WHERE parent=?').get(parent))
          error('A newer edit exists. Reopen the latest version or save a separate copy.');
      }
      db.prepare('INSERT INTO recording_edit VALUES (?,?,?,?,?,?,?,?)').run(
        id,projectId,parent?previous.family:id,parent,parent?previous.version+1:1,JSON.stringify(plan),stamp,new Date().toISOString());
      const source=db.prepare('INSERT INTO recording_source VALUES (?,?,?)');
      for(const [k,v] of Object.entries(sources))source.run(id,k,v.id);
      if(origin)db.prepare('INSERT INTO recording_copy VALUES (?,?,?)').run(id,origin,candidate);
      return open(projectId,id);
  }
  function copies(projectId,id){
    return db.prepare(`SELECT ${data}, e.plan->>'$.from' AS start,e.plan->>'$.to' AS end ${projection}
      WHERE e.project_id=? AND b.origin_id=? AND e.id=e.family ORDER BY b.candidate,e.rowid`).all(projectId,id);
  }
  return {
    open,ready,copies,shots:shotReviews(db,write,{ready,open,insert}),
    save(projectId,fields){return write(()=>insert(projectId,fields))},
    candidates(projectId,id,stamp){
      return write(()=>{
        const original=ready(projectId,id,stamp);
        if(!copies(projectId,id).some(r=>r.candidate)){
          const options=suggestWindows(original.edit);
          if(options.length<3)error('Keep a longer section to suggest three clips.');
          for(const [i,{from,to}] of options.entries()){
            insert(projectId,{...original.edit.plan,id:randomUUID(),copyOf:id,from,to,
              title:original.title.slice(0,85)+' · Clip '+(i+1)},i+1);
          }
        }
        return copies(projectId,id).filter(r=>r.candidate);
      });
    },
    decide(projectId,id,input){
      return write(()=>{
        const saved=ready(projectId,id,input.stamp);
        const priorId=saved.parent||saved.origin_id;
        if(!priorId)error('Choose two versions to compare.');
        const prior=ready(projectId,priorId,input.previous);
        if(!saved.output?.pinned||!prior.output?.pinned)error('Render both versions to compare them.');
        const range=changedRanges(prior.edit,saved.edit).find(r=>String(r.from)===input.from&&String(r.to)===input.to);
        if(!range)error('Choose a changed source range from this pair.');
        const vote=choice(input.choice,{A:1,B:1,retry:1},'preference');
        const reason=required(input.reason,'What changed for you',380);
        const fields=[key(input.id),id,priorId,range.from,range.to,range.kind,vote,reason];
        const cue=input.cue===undefined||input.cue===''?null:parseCue(input.cue,[range]).frame;
        const insert=db.prepare('INSERT INTO recording_choice VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').run(...fields);
        if(insert.changes){
          if(cue!==null)db.prepare('INSERT INTO recording_review_cue VALUES (?,?)').run(input.id,cue);
        }else if(!db.prepare(`SELECT 1 FROM recording_choice c LEFT JOIN recording_review_cue t ON t.review_id=c.id
          WHERE c.id=? AND edit_id=? AND before_id=? AND start=? AND end=? AND kind=? AND choice=? AND reason=? AND t.frame IS ?`)
          .get(...fields,cue))error('Reopen the pair to add another review.');
      });
    },
    review(projectId,id){
      const row=idTest.test(id??'')&&db.prepare(`SELECT c.id,c.edit_id,c.before_id,c.start,c.end,c.kind,c.choice,c.reason,t.frame AS cue
        FROM recording_choice c
        LEFT JOIN recording_review_cue t ON t.review_id=c.id JOIN recording_edit e ON e.id=c.edit_id WHERE e.project_id=? AND c.id=?`).get(projectId,id);
      if(!row)error('Review not found in this project.',404);
      if(row.cue!==null&&(row.cue<row.start||row.cue>=row.end))error('Check the original review frame.',409);
      const earlier=open(projectId,row.before_id),current=open(projectId,row.edit_id);
      if((current.parent||current.origin_id)!==earlier.id||!earlier.output||!current.output)
        error('Check the two original versions before using this review.');
      // Pin the exact pair, even when two clips share a title or a version number.
      // Unpinning and repinning a Library item never changes its identity.
      const frame=saved=>({
        id:saved.id,version:saved.version,stamp:saved.stamp,at:clockAt(saved.edit,row.cue??row.start),
        print:saved.output.id,asset:saved.output.asset_id,sha256:saved.output.sha256
      });
      const value={projectId,...row,fps:current.edit.plan.fps,a:frame(earlier),b:frame(current)};
      return {...value,digest:createHash('sha256').update(JSON.stringify(value)).digest('hex')};
    },
    decisions(projectId,id){
      return db.prepare(`SELECT c.*, t.frame AS cue, EXISTS (SELECT 1 FROM project_decision_review r
        WHERE r.review_id=c.id) AS decision FROM recording_choice c LEFT JOIN recording_review_cue t ON t.review_id=c.id
        JOIN recording_edit e ON e.id=c.edit_id
        WHERE e.project_id=? AND c.edit_id=? ORDER BY c.rowid DESC`).all(projectId,id);
    },
    pins(projectId){
      project(projectId);
      return db.prepare(pins+` WHERE p.project_id IS NOT NULL AND v.preview IN ('video/mp4','video/webm','audio/mpeg','audio/wav')
        ORDER BY a.title COLLATE NOCASE,v.rowid DESC`).all(projectId);
    },
    list(projectId){
      project(projectId);
      return db.prepare(`SELECT ${data} ${projection} WHERE e.project_id=? AND
        NOT EXISTS(SELECT 1 FROM recording_edit newer WHERE newer.family=e.family AND newer.version>e.version)
        ORDER BY e.rowid DESC`).all(projectId);
    },
    history(projectId,id){
      const {family}=open(projectId,id);
      return db.prepare(`SELECT ${data} ${projection} WHERE e.project_id=? AND e.family=? ORDER BY e.version DESC`).all(projectId,family);
    },
    pin(projectId,id,stamp,snapshot,receipt){
      return write(()=>{
        const saved=ready(projectId,id,stamp);
        let output;
        if(saved.output){
          if(snapshot)error('This edit already has a render. Reopen the version.');
          output={assetId:saved.output.asset_id,versionId:saved.output.id};
        }else{
          if(!snapshot||snapshot.preview!=='video/mp4'||receipt.frames!==saved.edit.length||receipt.fps!==saved.edit.plan.fps)
            error('The rendered timing does not match this edit.');
          output=saveVersion(null,{title:saved.title,label:`Edit v${saved.version} · ${receipt.frames} frames`,
            tool:'GameBrain · Local FFmpeg',credit:'See project edit sources.',rights:'Review all source rights before sharing.'},snapshot);
          db.prepare('INSERT INTO recording_print VALUES (?,?,?,?)').run(id,output.versionId,JSON.stringify(receipt),new Date().toISOString());
        }
        pinVersion(projectId,output.versionId);
        return output;
      });
    }
  };
}
