import {StudioError} from '../studio-fields.mjs';
import {directorTiming} from './store.mjs';
import {locateNote} from './sequence.mjs';

// GameBrain owns the bookmark. Director still owns its snapshots and returns.
// No imported prose, note, asset, path or host credential is copied here.
export const directorCueSchema=`
  CREATE TABLE IF NOT EXISTS director_story_cue (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    board TEXT NOT NULL REFERENCES storyboard(id), board_version INTEGER NOT NULL,
    revision TEXT NOT NULL, sha256 TEXT NOT NULL, placement TEXT NOT NULL,
    shot TEXT NOT NULL, native TEXT NOT NULL, offset INTEGER NOT NULL CHECK(offset>=0),
    frame INTEGER NOT NULL CHECK(frame>=0),
    take TEXT NOT NULL REFERENCES beat_passage(take),
    review TEXT NOT NULL REFERENCES beat_review(id),
    decision TEXT NOT NULL REFERENCES chapter_decision(id),
    start INTEGER NOT NULL, end INTEGER NOT NULL, created TEXT NOT NULL,
    UNIQUE(board,board_version,placement,offset,take,review)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS director_story_take ON director_story_cue(project_id,take);
  PRAGMA user_version=234;
`;
const changed=()=>{throw new StudioError('Reopen the original Director timing and check the approved passage and scene.',409);};
const missing=()=>{throw new StudioError('Open a saved frame in this project.',404);};
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value);
export const linkFields=['id','board','version','revision','sha256','placement','shot','native','offset','frame','take','review'];

export function directorCues(db,write,boards,lab){
  const select=db.prepare('SELECT * FROM director_story_cue WHERE project_id=? AND id=?');
  const byTake=db.prepare(`SELECT id,revision,placement,frame,offset FROM director_story_cue
    WHERE project_id=? AND take=? ORDER BY rowid DESC`);
  const byVersion=db.prepare(`SELECT c.id,c.revision,c.sha256,c.placement,c.shot,c.frame,c.offset,c.native,
      json_extract(t.content,'$.title') AS title,t.version FROM director_story_cue c
    JOIN beat_take t ON c.take=t.id AND t.project_id=c.project_id
    WHERE c.project_id=? AND c.board=? AND c.board_version=? ORDER BY c.rowid DESC`);
  const available=db.prepare(`SELECT t.id FROM beat_take t JOIN beat_passage a ON a.take=t.id
    WHERE t.project_id=? AND t.version=(SELECT max(version) FROM beat_take WHERE story=t.story)
      AND (SELECT decision FROM beat_review WHERE take=t.id ORDER BY rowid DESC LIMIT 1)='approve'
    ORDER BY t.rowid DESC`);
  function choices(p,board,timing){
    const options=[];
    for(const row of available.all(p)){
      const take=lab.open(p,row.id),review=take.reviews[0]?.id;
      if(!take.passage||!lab.currentApproval(take,review))continue;
      options.push({take:take.id,review,title:take.scene.title,version:take.version,
        chapter:take.passage.title,edition:take.passage.version});
    }
    const saved=byVersion.all(p,board.id,board.version).filter(row=>{
      const i=timing.source.shots.findIndex(s=>s.placement===row.placement);
      try{return timing.native[i]===row.native&&row.frame===locateNote(timing.source,row);}
      catch{return false;}
    });
    return {project:p,board:board.id,version:board.version,options,saved};
  }
  function timing(p,row){
    const board=boards.get(p,row.board,row.board_version);
    const view=directorTiming(db,p,board);
    if(!view?.source||board.version!==row.board_version)changed();
    const frame=locateNote(view.source,row);
    const index=view.source.shots.findIndex(s=>s.placement===row.placement);
    if(frame!==row.frame||view.native[index]!==row.native)changed();
    return {source:view.source,index,notes:view.notes.filter(n=>n.placement===row.placement&&n.offset===row.offset)};
  }
  function open(p,id){
    const row=uuid(id)&&select.get(p,id);
    if(!row)missing();
    const take=lab.open(p,row.take),pin=take.passage;
    if(!pin||row.decision!==pin.decision||row.start!==pin.start||row.end!==pin.end||
        !take.reviews.some(r=>r.id===row.review&&r.decision==='approve'))changed();
    const {source,index,notes}=timing(p,row);
    return {id,take,review:row.review,source,index,notes,board:row.board,version:row.board_version,frame:row.frame,offset:row.offset,
      current:lab.currentApproval(take,row.review)};
  }
  function save(p,input){
    if(!input||Object.keys(input).length!==linkFields.length||!linkFields.every(k=>Object.hasOwn(input,k))||
       ![input.id,input.board,input.take,input.review,input.native].every(uuid)||
       !Number.isSafeInteger(input.version)||input.version<1)changed();
    return write(()=>{
      const {id,board,version,revision,sha256,placement,shot,native,offset,frame,take,review}=input;
      const row={board,board_version:version,revision,sha256,placement,shot,native,offset,frame,take,review};
      const existing=db.prepare('SELECT * FROM director_story_cue WHERE id=?').get(id);
      if(existing){
        if(existing.project_id!==p||Object.entries(row).some(([key,value])=>existing[key]!==value))changed();
        return open(p,id);
      }
      const {passage}=lab.approved(p,take,review);
      if(!passage||passage.changed)changed();
      timing(p,row);
      const previous=db.prepare(`SELECT id FROM director_story_cue WHERE project_id=? AND board=? AND board_version=?
        AND placement=? AND offset=? AND take=? AND review=?`).get(p,board,version,placement,offset,take,review);
      if(previous)return open(p,previous.id);
      db.prepare('INSERT INTO director_story_cue VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        id,p,board,version,revision,sha256,placement,shot,native,offset,frame,take,review,
        passage.decision,passage.start,passage.end,new Date().toISOString());
      return open(p,id);
    });
  }
  return {open,save,choices,forTake:(p,take)=>byTake.all(p,take)};
}
