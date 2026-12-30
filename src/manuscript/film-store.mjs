import {isDeepStrictEqual} from 'node:util';
import {StudioError} from '../studio-fields.mjs';
import {isScriptPath,readScriptSelection,shotPath,shotSource} from '../screenplay/shots.mjs';
import {afterChoice,choiceOrigin} from '../story-lab/continuation.mjs';
import {filmFields,filmScript} from './film.mjs';

export const chapterFilmSchema=`
  CREATE TABLE IF NOT EXISTS chapter_storyboard (
    storyboard_id TEXT PRIMARY KEY,
    version INTEGER NOT NULL DEFAULT 1 CHECK(version=1),
    decision TEXT NOT NULL REFERENCES chapter_decision(id),
    start INTEGER NOT NULL CHECK(start>=0), end INTEGER NOT NULL CHECK(end>start AND end-start<=1100),
    first INTEGER NOT NULL CHECK(first BETWEEN 1 AND 1440),
    middle INTEGER NOT NULL CHECK(middle BETWEEN 1 AND 1440),
    last INTEGER NOT NULL CHECK(last BETWEEN 1 AND 1440),
    FOREIGN KEY(storyboard_id,version) REFERENCES storyboard_version(storyboard_id,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS chapter_storyboard_source ON chapter_storyboard(decision);
  PRAGMA user_version=162;
`;
// Standalone film timing belongs to board version one. No manuscript,
// approval or source text is needed to start a film from scratch.
export const shortBoardSchema=`
  CREATE TABLE IF NOT EXISTS short_storyboard (
    storyboard_id TEXT PRIMARY KEY,
    version INTEGER NOT NULL DEFAULT 1 CHECK(version=1),
    first INTEGER NOT NULL CHECK(first BETWEEN 1 AND 1440),
    middle INTEGER NOT NULL CHECK(middle BETWEEN 1 AND 1440),
    last INTEGER NOT NULL CHECK(last BETWEEN 1 AND 1440),
    FOREIGN KEY(storyboard_id,version) REFERENCES storyboard_version(storyboard_id,version)
  ) STRICT;
`;
const joined=`FROM chapter_storyboard f JOIN chapter_decision d ON d.id=f.decision
  JOIN chapter_version v ON v.id=d.revision JOIN storyboard b ON b.id=f.storyboard_id AND b.project_id=v.project_id`;
const changed=`f.decision<>(SELECT id FROM chapter_decision WHERE chapter=v.chapter ORDER BY rowid DESC LIMIT 1) AS changed`;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const conflict=()=>{throw new StudioError('The source or storyboard changed. Check the saved version before continuing.',409)};

export function createChapterFilms(db,write,book,boards,lab){
  const relation=db.prepare(`SELECT r.take,c.review,c.arm FROM choice_storyboard c
    JOIN beat_review r ON r.id=c.review JOIN storyboard b ON b.id=c.board
    WHERE b.project_id=? AND b.id=?`);
  function pathOf(p,id){
    const row=relation.get(p,id);
    return row&&afterChoice(row.take,row.review,row.arm);
  }
  function forTake(p,id){
    return db.prepare(`SELECT c.board,c.review,c.arm,json_extract(s.content,'$.title') AS title
      FROM choice_storyboard c JOIN beat_review r ON r.id=c.review
      JOIN storyboard b ON b.id=c.board JOIN storyboard_version s ON s.storyboard_id=b.id AND s.version=1
      WHERE b.project_id=? AND r.take=? ORDER BY c.rowid DESC`).all(p,id);
  }
  // These private links are deliberately outside storyboard content. Even
  // a review of the whole board must not inherit the book or its approval.
  function origin(p,id,version){
    const row=db.prepare(`SELECT d.revision,v.version,f.decision,f.start,f.end,f.first,f.middle,f.last,${changed}
      ${joined} WHERE v.project_id=? AND b.id=?`).get(p,id);
    if(!row){
      const timing=db.prepare(`SELECT first,middle,last FROM short_storyboard JOIN storyboard b ON b.id=storyboard_id
        WHERE b.project_id=? AND b.id=?`).get(p,id);
      if(!timing)return null;
      const path=pathOf(p,id);
      const item=path&&choiceOrigin(lab.open,p,path,true);
      const choice=item&&{take:item.id,version:item.version,arm:item.arm,current:item.current};
      return {standalone:true,...shotSource(db,p,id),changed:false,...(choice&&{choice}),...(version===1?{frames:[timing.first,timing.middle,timing.last]}:{})};
    }
    const {first,middle,last,changed:stale,...source}=row;
    return {...source,...shotSource(db,p,id),changed:!!stale,...(version===1?{frames:[first,middle,last]}:{})};
  }
  function list(p,revision){
    return db.prepare(`SELECT b.id,s.version,json_extract(s.content,'$.title') AS title,${changed}
      ${joined} JOIN storyboard_version s ON s.storyboard_id=b.id
      WHERE v.project_id=? AND v.id=? AND s.version=(SELECT max(version) FROM storyboard_version WHERE storyboard_id=b.id)
      ORDER BY f.rowid DESC`).all(p,revision).map(row=>({...row,changed:!!row.changed}));
  }
  function commit(p,input,selection,path){
    if(!input||typeof input.id!=='string'||!uuid.test(input.id)||Object.keys(input).length!==filmFields.length+1||
      !filmFields.every(k=>Object.hasOwn(input,k)))throw new StudioError('Check the film fields.');
    const id=input.id;
    let script;
    try{script=filmScript(input)}catch(error){throw new StudioError(error.message)}
    const {board,frames}=script;
    return write(()=>{
      const scene=isScriptPath(path)?readScriptSelection(db,p,path):null;
      const passage=scene?scene.chapter:selection;
      const pin=passage?.pin;
      const from=path===undefined||scene?null:choiceOrigin(lab.open,p,path);
      if(passage){
        const source=book.passage(p,pin);
        if(source.revision!==passage.revision||source.changed)conflict();
      }
      if(db.prepare('SELECT 1 FROM storyboard WHERE id=?').get(id)){
        const prior=origin(p,id,1);
        if(!prior||(shotPath(db,p,id)??pathOf(p,id))!==path||!isDeepStrictEqual(prior.frames,frames))conflict();
        if(passage?prior.decision!==pin.decision||prior.start!==pin.start||prior.end!==pin.end:!prior.standalone)
          conflict();
        const {title,format,intent,shots}=boards.get(p,id,1);
        if(!isDeepStrictEqual({title,format,intent,shots:shots.map(({id,...cue})=>cue)},board))conflict();
        return id;
      }
      boards.fromPassage(p,id,board);
      if(!passage)db.prepare('INSERT INTO short_storyboard(storyboard_id,first,middle,last) VALUES(?,?,?,?)').run(id,...frames);
      else db.prepare(`INSERT INTO chapter_storyboard(storyboard_id,decision,start,end,first,middle,last)
        VALUES(?,?,?,?,?,?,?)`).run(id,pin.decision,pin.start,pin.end,...frames);
      if(scene)db.prepare('INSERT INTO screenplay_board(board,decision,revision,scene,start,end) VALUES(?,?,?,?,?,?)')
        .run(id,scene.decision,scene.revision,scene.key,scene.start,scene.end);
      if(from)db.prepare('INSERT INTO choice_storyboard(board,review,arm) VALUES(?,?,?)').run(id,from.review,from.arm);
      return id;
    });
  }
  return {origin,list,save:(p,revision,pin,input)=>commit(p,input,{revision,pin}),
    forTake,saveShort:(p,input,path)=>commit(p,input,null,path)};
}
