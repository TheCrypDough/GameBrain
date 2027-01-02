import {isDeepStrictEqual} from 'node:util';
import {choice,required,StudioError} from '../studio-fields.mjs';
import {clipTimes} from '../content-store.mjs';
import {reviewAnswers} from '../review-answers.mjs';
import {takeCheck} from './takes-exercise.mjs';
import {kinds} from './store.mjs';

export const takeSchema=`
  CREATE TABLE IF NOT EXISTS shot_take (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    board TEXT NOT NULL,
    version INTEGER NOT NULL,
    shot TEXT NOT NULL,
    code TEXT NOT NULL,
    ordinal INTEGER NOT NULL CHECK(ordinal>0),
    reference_id TEXT REFERENCES shot_reference(id),
    file TEXT NOT NULL REFERENCES library_version(id),
    start_ms INTEGER NOT NULL CHECK(start_ms>=0),
    end_ms INTEGER NOT NULL CHECK(end_ms-start_ms>=100),
    stage TEXT NOT NULL CHECK(stage IN ('test','finish')),
    delta TEXT NOT NULL,
    saved TEXT NOT NULL,
    UNIQUE(project_id,board,shot,ordinal),
    UNIQUE(project_id,code,ordinal),
    FOREIGN KEY(board,version) REFERENCES storyboard_version(storyboard_id,version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS shot_take_review (
    id TEXT PRIMARY KEY,
    take_id TEXT NOT NULL REFERENCES shot_take(id),
    revision INTEGER NOT NULL CHECK(revision>0),
    decision TEXT NOT NULL CHECK(decision IN ('hold','fix','keep')),
    mark_ms INTEGER CHECK(mark_ms>=0),
    note TEXT NOT NULL,
    saved TEXT NOT NULL,
    UNIQUE(take_id,revision)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS shot_take_use (
    id TEXT PRIMARY KEY,
    review_id TEXT NOT NULL REFERENCES shot_take_review(id),
    board TEXT NOT NULL,
    expected INTEGER NOT NULL,
    placed INTEGER NOT NULL,
    FOREIGN KEY(board,placed) REFERENCES storyboard_version(storyboard_id,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS shot_take_by_review ON shot_take_use(review_id);
  PRAGMA user_version=267;
`;

// One exact keeper decision may lead to several independently reviewed
// full takes. A later change of mind never moves this historical link.
export const takeFinishSchema=`
  CREATE TABLE IF NOT EXISTS shot_take_finish (
    take_id TEXT PRIMARY KEY REFERENCES shot_take(id),
    review_id TEXT NOT NULL REFERENCES shot_take_review(id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS shot_finish_by_review ON shot_take_finish(review_id);
  PRAGMA user_version=275;
`;

export const stages={test:'Motion test',finish:'Full take'};
export const decisions={hold:'Undecided',fix:'Needs a fix',keep:'Keeper'};
const digits=n=>String(n).padStart(2,'0');
const identity=id=>typeof id==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u.test(id);
const fresh=()=>new StudioError('This take changed. Reopen the log and check your selection.',409);
const unpinned=()=>new StudioError('Pin that video version to this project before using it.',409);
const missing=()=>new StudioError('That take is unavailable in this project.',404);
const plain=(value,label,limit)=>{
  if(!value||typeof value==='string'&&!value.trim())return '';
  const text=required(value,label,limit);
  if(!text.isWellFormed()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(text))
    throw new StudioError('Use plain text for '+label+'.');
  return text;
};
export function sameDirection(source,current){
  const selected=current.shots.find(s=>s.id===source.shot.id);
  const look=s=>[s.title,s.picture,s.notes,s.still?.id,s.standIn];
  return Boolean(selected&&source.board.format===current.format&&isDeepStrictEqual(look(selected),look(source.shot)));
}

const columns=`SELECT t.*,v.asset_id,a.title AS filename,v.label, p.version_id IS NOT NULL AS pinned,
  EXISTS (SELECT 1 FROM story_preview d WHERE d.take=t.id) AS hasStory,
  link.review_id AS test_review,prior.take_id AS test_take,
  r.id AS review_id, COALESCE(r.revision,0) AS review, COALESCE(r.decision,'hold') AS decision,r.note,r.mark_ms,
  json_extract(f.direction,'$.title') AS set_title,f.version AS set_version,
  json_extract(b.content,'$.title') AS sequence,
  (SELECT json_extract(value,'$.title') FROM json_each(b.content,'$.shots') WHERE json_extract(value,'$.id')=t.shot) AS title
  FROM shot_take t JOIN storyboard_version b ON b.storyboard_id=t.board AND b.version=t.version
  JOIN library_version v ON v.id=t.file JOIN library_asset a ON a.id=v.asset_id
  LEFT JOIN project_library_version p ON p.project_id=t.project_id AND p.version_id=t.file
  LEFT JOIN shot_reference f ON f.id=t.reference_id
  LEFT JOIN shot_take_finish link ON link.take_id=t.id
  LEFT JOIN shot_take_review prior ON prior.id=link.review_id
  LEFT JOIN shot_take_review r ON r.take_id=t.id AND r.revision=(
    SELECT max(revision) FROM shot_take_review WHERE take_id=t.id)
  WHERE t.project_id=?`;
function display(row){
  return {...row,slate:row.code+'-T'+digits(row.ordinal)};
}

export function takeStore(db,write,{storyboards,library,refs}){
  // Creation order, then first appearance in this sequence. Editing the
  // storyboard or moving a shot does not renumber the production slate.
  function code(p,board,shot){
    const known=db.prepare('SELECT code FROM shot_take WHERE project_id=? AND board=? AND shot=? LIMIT 1').get(p,board,shot);
    if(known)return known.code;
    const {n}=db.prepare(`SELECT count(*) AS n FROM storyboard
      WHERE project_id=? AND rowid<=(SELECT rowid FROM storyboard WHERE id=?)`).get(p,board);
    const order=db.prepare(`SELECT json_extract(s.value,'$.id') AS id FROM storyboard_version b,json_each(b.content,'$.shots') s
      WHERE b.storyboard_id=? ORDER BY b.version,s.key`);
    const seen=new Set();
    for(const row of order.iterate(board)){
      seen.add(row.id);
      if(row.id===shot)return 'S'+digits(n)+'-C'+digits(seen.size);
    }
    throw missing();
  }
  function get(p,id){
    const row=identity(id)&&db.prepare(columns+' AND t.id=?').get(p,id);
    if(!row)throw missing();
    return display(row);
  }
  function index(p){
    const boards=storyboards.list(p);
    const rows=db.prepare(columns+' ORDER BY t.rowid DESC').all(p).map(display);
    return {boards,rows};
  }
  function matches(p,anchor,setId){
    const {board,version,shot}=anchor;
    const row=db.prepare('SELECT 1 FROM shot_reference WHERE project_id=? AND id=? AND board=? AND board_version=? AND shot=?')
      .get(p,setId,board,version,shot);
    if(!row)throw new StudioError('Choose the reference set for this exact shot and storyboard version.',409);
  }
  function testKeeper(p,anchor,review){
    const row=identity(review)&&db.prepare(columns+' AND r.id=?').get(p,review);
    if(!row||row.board!==anchor.board||row.shot!==anchor.shot||row.version!==anchor.version||
      row.stage!=='test'||row.decision!=='keep')
      throw new StudioError('Choose the current keeper decision on a motion test for this exact shot.',409);
    if(!row.pinned)throw unpinned();
    return display(row);
  }
  function open(p,anchor,selected=null,finish=null){
    const {board,version,shot}=anchor;
    const origin=storyboards.shot(p,board,version,shot);
    const current=storyboards.get(p,board);
    if(selected)matches(p,anchor,selected);
    const rows=db.prepare(columns+' AND t.board=? AND t.shot=? ORDER BY t.ordinal DESC').all(p,board,shot).map(display);
    const decisions=db.prepare(`SELECT r.* FROM shot_take_review r JOIN shot_take t ON t.id=r.take_id
      WHERE t.project_id=? AND t.board=? AND t.shot=? ORDER BY r.revision DESC`).all(p,board,shot);
    const sets=db.prepare(`SELECT id,json_extract(direction,'$.title') AS title,version
      FROM shot_reference WHERE project_id=? AND board=? AND board_version=? AND shot=? ORDER BY rowid DESC`)
      .all(p,board,version,shot);
    const versions=new Map([[version,origin]]);
    const byTake=new Map(rows.map(row=>[row.id,row]));
    for(const r of rows){
      if(!versions.has(r.version))versions.set(r.version,storyboards.shot(p,board,r.version,shot));
      r.compatible=sameDirection(versions.get(r.version),current);
      r.history=[];
    }
    for(const d of decisions)byTake.get(d.take_id).history.push(d);
    for(const r of rows)if(r.test_review){
      const test=byTake.get(r.test_take);
      const decision=test.history.find(d=>d.id===r.test_review);
      r.motion={id:test.id,slate:test.slate,pinned:test.pinned,revision:decision.revision,
        mark:decision.mark_ms,current:test.review_id===decision.id};
    }
    const keeper=finish===null?null:testKeeper(p,anchor,finish);
    if(keeper){
      if(selected!==null)throw fresh();
      selected=keeper.reference_id;
    }
    return {anchor,...origin,current,code:code(p,board,shot),sets,selected,rows,keeper,
      files:refs.pins(p).filter(f=>['video/mp4','video/webm'].includes(f.preview))};
  }
  function file(p,id){
    const pin=identity(id)&&db.prepare(`SELECT v.asset_id FROM project_library_version p
      JOIN library_version v ON p.version_id=v.id WHERE p.project_id=? AND v.id=? AND v.preview IN ('video/mp4','video/webm')`).get(p,id);
    if(!pin)throw unpinned();
    return library.version(pin.asset_id,id);
  }
  // Probe outside the SQLite write lock. Repeat the session, source and
  // version checks in the transaction before writing anything.
  async function verified(p,id,end,verify,check,action){
    check();
    const source=file(p,id);
    await verify(source,end,true);
    return write(()=>{
      check();
      if(file(p,id).sha256!==source.sha256)throw unpinned();
      return action();
    });
  }

  async function log(p,anchor,fields,verify,check){
    const {board,version,shot}=anchor;
    const {request,file:id,reference,finish}=fields;
    if(finish!==undefined&&!identity(finish))throw fresh();
    if(!identity(request)||reference!==''&&!identity(reference))throw fresh();
    storyboards.shot(p,board,version,shot);
    if(reference)matches(p,anchor,reference);
    const [start,end]=clipTimes(fields);
    const stage=choice(fields.stage,stages,'take type'),delta=plain(fields.delta,'take direction',1400);
    return verified(p,id,end,verify,check,()=>{
      const prev=db.prepare(`SELECT t.*,f.review_id AS test_review FROM shot_take t
        LEFT JOIN shot_take_finish f ON f.take_id=t.id WHERE t.id=?`).get(request);
      if(prev){
        if(prev.project_id!==p||prev.test_review!==(finish??null)||prev.board!==board||prev.version!==version||prev.shot!==shot||prev.file!==id||
          prev.reference_id!==(reference||null)||prev.start_ms!==start||prev.end_ms!==end||prev.stage!==stage||prev.delta!==delta)
          throw fresh();
        return get(p,request);
      }
      if(finish){
        const keeper=testKeeper(p,anchor,finish);
        if(stage!=='finish'||keeper.file===id||keeper.reference_id!==(reference||null))
          throw new StudioError('Choose a different pinned version for the full take. Keep the motion test’s references.',409);
      }
      const {n}=db.prepare('SELECT COALESCE(max(ordinal),0)+1 AS n FROM shot_take WHERE project_id=? AND board=? AND shot=?').get(p,board,shot);
      db.prepare('INSERT INTO shot_take VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(request,p,board,version,shot,code(p,board,shot),n,reference||null,id,start,end,stage,delta,new Date().toISOString());
      if(finish)db.prepare('INSERT INTO shot_take_finish VALUES (?,?)').run(request,finish);
      return get(p,request);
    });
  }
  function review(p,id,fields){
    const {request,expected,mark}=fields;
    if(!identity(request))throw fresh();
    const decision=choice(fields.decision,decisions,'review decision');
    const note=plain(fields.note,'review note',600);
    if(decision==='fix'&&!note)throw new StudioError('Describe what to fix in this take.');
    const at=mark===''?null:Number(mark);
    return write(()=>{
      const row=get(p,id);
      if(at!==null&&(!/^\d{1,4}(?:\.\d{1,3})?$/u.test(mark)||Math.round(at*1000)>=row.end_ms-row.start_ms))
        throw new StudioError('Mark a moment inside the trimmed take, starting at zero.');
      const ms=at===null?null:Math.round(at*1000);
      const prev=db.prepare('SELECT * FROM shot_take_review WHERE id=?').get(request);
      if(prev){
        if(prev.take_id!==id||prev.decision!==decision||prev.mark_ms!==ms||prev.note!==note||String(prev.revision-1)!==expected)throw fresh();
        return row;
      }
      if(expected!==String(row.review))throw fresh();
      db.prepare('INSERT INTO shot_take_review VALUES (?,?,?,?,?,?,?)')
        .run(request,id,row.review+1,decision,ms,note,new Date().toISOString());
      return get(p,id);
    });
  }
  async function place(p,id,fields,verify,check){
    const {request,review,expected}=fields;
    if(!identity(request)||!identity(review))throw fresh();
    const take=get(p,id);
    return verified(p,take.file,take.end_ms,verify,check,()=>{
      const prev=db.prepare('SELECT * FROM shot_take_use WHERE id=?').get(request);
      if(prev){
        const original=db.prepare('SELECT take_id FROM shot_take_review WHERE id=?').get(review);
        if(original?.take_id!==id||prev.review_id!==review||String(prev.expected)!==expected)throw fresh();
        return {board:prev.board,version:prev.placed,shot:take.shot};
      }
      const row=get(p,id);
      if(row.review_id!==review||row.decision!=='keep')throw fresh();
      const source=storyboards.shot(p,row.board,row.version,row.shot);
      const board=storyboards.get(p,row.board);
      if(expected!==String(board.version)||!sameDirection(source,board))
        throw new StudioError('The storyboard changed. Compare the current shot before placing footage.',409);
      const version=storyboards.placeTake(p,board.id,board.version,row.shot,row.file,row.start_ms,row.end_ms);
      db.prepare('INSERT INTO shot_take_use VALUES (?,?,?,?,?)').run(request,review,board.id,board.version,version);
      return {board:board.id,version,shot:row.shot};
    });
  }
  // Retrieve one decision, even after a later review replaced it. Never
  // derive what the crew saw from the current state of the take.
  function decision(p,id){
    const review=identity(id)&&db.prepare(`SELECT r.* FROM shot_take_review r
      JOIN shot_take t ON t.id=r.take_id WHERE t.project_id=? AND r.id=?`).get(p,id);
    if(!review)throw missing();
    const {board,version,shot,slate,stage,start_ms,end_ms,reference_id}=get(p,review.take_id);
    const counts=new Map();
    if(reference_id)for(const item of refs.open(p,reference_id).items){
      if(item.entry&&Object.hasOwn(kinds,item.role))counts.set(item.role,1+(counts.get(item.role)||0));
    }
    const references=[...counts].map(([role,n])=>kinds[role][1]+' × '+n);
    return {row:{board,version,shot,slate,stage,start_ms,end_ms},review,references};
  }
  function replies(p,anchor,id){
    const {row,review}=decision(p,id);
    if(row.board!==anchor.board||row.version!==anchor.version||row.shot!==anchor.shot)throw missing();
    const take=get(p,review.take_id),mark=review.mark_ms;
    const rows=reviewAnswers(db,p,'slate.'+id,review.revision).map(({author,body,role,kind})=>{
      const check=kind==='slate'?takeCheck(role,mark,body):undefined;
      return {author,body,check};
    });
    return {id,take:take.id,mark,rows,pinned:!!take.pinned};
  }
  return {index,open,get,log,review,decision,place,replies};
}
