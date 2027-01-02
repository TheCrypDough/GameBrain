import {createHash,randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {cleanPass,reviewClock} from './notes.mjs';

export const frameNoteSchema=`
  CREATE TABLE IF NOT EXISTS frame_note_pass(
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    movie TEXT NOT NULL REFERENCES library_version(id), version INTEGER NOT NULL CHECK(version>0),
    parent TEXT REFERENCES frame_note_pass(id), created TEXT NOT NULL,
    record TEXT NOT NULL CHECK(json_valid(record)), digest TEXT NOT NULL,
    UNIQUE(project_id,movie,version)
  ) STRICT;
  PRAGMA user_version=153;
`;
const missing=()=>new StudioError('Open a review of a video pinned in this project.',404);
const changed=()=>new StudioError('The movie or review changed. Check your saved version.',409);
const seal=(row,file)=>createHash('sha256').update(JSON.stringify([row.project_id,row.movie,file.sha256,
  row.id,row.version,row.parent,row.record])).digest('hex');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

function normalize(data){
  if(!data?.clock)throw new StudioError('Choose the review clock.');
  try{
    const clock=reviewClock(data.clock),notes=cleanPass(clock,data.notes);
    const focus=data.focus??notes.find(n=>!n.resolved)?.id??notes[0].id;
    if(!notes.some(n=>n.id===focus))throw new Error('Select one of these notes for the crew.');
    return {clock,notes,focus};
  }catch(e){throw new StudioError(e.message);}
}

export function frameNotebook(db,write,library,roomMovies,locationFilms,worldFilms){
  const videos=p=>library.edits.pins(p).filter(f=>f.kind==='video');
  function file(p,id){
    const item=videos(p).find(v=>v.id===id);
    if(!item)throw missing();
    return item;
  }
  // Renders have an authoritative frame clock. For other pinned recordings
  // the creator's review grid is useful for seeking, not a codec measurement.
  function origin(p,id){
    const edit=db.prepare(`SELECT e.id FROM recording_edit e JOIN recording_print r ON r.edit_id=e.id
      WHERE e.project_id=? AND r.version_id=?`).get(p,id);
    if(edit){
      const saved=library.edits.open(p,edit.id);
      const {width,height,fps,frames}=saved.receipt;
      const clock=reviewClock({width,height,fps,frames,duration:frames/fps});
      return {clock,edit:{id:edit.id,version:saved.version,clips:saved.edit.clips.map(({start,end,dest})=>({start,end,dest}))}};
    }
    const walk=roomMovies.byPin(p,id);
    if(walk){
      const {frames,key}=walk;
      return {clock:reviewClock({fps:24,frames,width:1280,height:720,duration:frames/24}),walk:{key,id:walk.id}};
    }
    const route=locationFilms.byPin(p,id);
    if(route){
      const {frames}=route;
      return {clock:reviewClock({fps:24,frames,width:1280,height:720,duration:frames/24}),route};
    }
    const world=worldFilms.byPin(p,id);
    if(world){
      const {fps,frames,width,height,take}=world;
      const clock=reviewClock({fps,frames,width,height,duration:frames/fps});
      // Before camera returns, a movie could already have a manually
      // chosen still or review grid. Never reinterpret an existing mark.
      const prior=db.prepare(`SELECT 1 FROM frame_still
        WHERE project_id=? AND movie=? AND clock<>? LIMIT 1`).get(p,id,JSON.stringify(clock));
      if(!prior)return {clock,landscape:{take,id}};
    }
    return {};
  }
  function history(p,id){
    return db.prepare(`SELECT id,version,created FROM frame_note_pass WHERE project_id=? AND movie=?
      ORDER BY version DESC`).all(p,id);
  }
  function open(p,id,review){
    const item=file(p,id),versions=history(p,id);
    let source=origin(p,id);
    const selected=review??versions[0]?.id;
    let pass=null;
    if(selected){
      const row=db.prepare('SELECT * FROM frame_note_pass WHERE project_id=? AND movie=? AND id=?').get(p,id,selected);
      if(!row)throw missing();
      if(row.digest!==seal(row,item))throw changed();
      const data=normalize(JSON.parse(row.record));
      if(source.landscape&&!same(data.clock,source.clock))source={};
      if(source.clock&&!same(data.clock,source.clock))throw changed();
      pass={...data,id:row.id,parent:row.parent,version:row.version,created:row.created};
    }
    return {file:item,versions,pass,clock:source.clock??pass?.clock??null,source};
  }
  function review(p,id){
    const row=db.prepare('SELECT movie FROM frame_note_pass WHERE project_id=? AND id=?').get(p,id);
    if(!row)throw missing();
    return open(p,row.movie,id);
  }
  function save(p,id,fields){
    return write(()=>{
      const {file:item,clock,pass}=open(p,id);
      if(item.sha256!==fields?.digest)throw changed();
      const data=normalize(fields);
      if(clock&&!same(clock,data.clock))throw new StudioError('Keep the original review clock.',409);
      const record=JSON.stringify(data);
      if(Buffer.byteLength(record)>512*1024)throw new StudioError('Use fewer pen strokes in this pass.',413);
      if(pass&&same(data,{clock,notes:pass.notes,focus:pass.focus})&&
        (fields.parent===pass.id||fields.parent===pass.parent))return pass;
      if((pass?.id??null)!==fields.parent)throw new StudioError('A newer review exists. Export your changes before reopening.',409);
      const row={project_id:p,movie:id,id:randomUUID(),parent:fields.parent,version:(pass?.version??0)+1,record};
      db.prepare('INSERT INTO frame_note_pass VALUES(?,?,?,?,?,?,?,?)')
        .run(row.id,p,id,row.version,row.parent,new Date().toISOString(),record,seal(row,item));
      return review(p,row.id).pass;
    });
  }
  function chosenFrame(p,trial){
    const id=trial.cards[trial.pick].version;
    const row=db.prepare(`SELECT s.movie,s.clock,s.frame FROM frame_still s
      JOIN project_library_version m ON m.project_id=s.project_id AND m.version_id=s.movie
      WHERE s.project_id=? AND s.version_id=?`).get(p,id);
    if(!row)return null;
    const view=open(p,row.movie);
    let clock;
    try{clock=reviewClock(JSON.parse(row.clock));}catch{throw changed();}
    // A later review might use a different grid. Never reinterpret a picked frame.
    if(view.clock&&!same(view.clock,clock))return null;
    const image=library.stills.cached({p,file:view.file,clock,frame:row.frame});
    if(image?.id!==id||row.frame>=clock.frames)throw changed();
    return {movie:row.movie,frame:row.frame,trial:trial.id,clock,image};
  }
  return {file,open,save,review,chosenFrame,list(p){
    const recent=new Map(db.prepare(`SELECT movie,max(version) AS revision FROM frame_note_pass
      WHERE project_id=? GROUP BY movie`).all(p).map(r=>[r.movie,r.revision]));
    return videos(p).map(({id,title,label})=>({id,title,label,revision:recent.get(id)}));
  }};
}
