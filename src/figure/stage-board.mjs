import {StudioError} from '../studio-fields.mjs';
import {coverage,maxDuration,readStage} from './stage.mjs';

// Board v1 is immutable. Keep its private directions and timing separate
// from a camera plan, its render payload, the actor takes and the shot list.
export const stageBoardSchema=`
  CREATE TABLE IF NOT EXISTS performance_board (
    scene TEXT PRIMARY KEY REFERENCES performance_scene(id),
    board TEXT NOT NULL,version INTEGER NOT NULL CHECK(version=1),
    FOREIGN KEY(board,version) REFERENCES storyboard_version(storyboard_id,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS production_board ON performance_board(board);
  PRAGMA user_version=242;
`;

function check(ok){
  if(!ok)throw new StudioError('Open a three-shot board in this project and check its timing.',409);
}

export function stageTiming(board,frames){
  check(Array.isArray(frames)&&frames.length===3&&frames.every(n=>Number.isInteger(n)&&n>0&&n<=1440));
  const sum=values=>values.reduce((a,b)=>a+b,0);
  const scale=Math.min(1,maxDuration/sum(frames),240/Math.max(...frames));
  // Round cumulative boundaries so a half frame is never counted twice.
  let elapsed=0;
  const lengths=frames.map(n=>{
    const start=Math.round(elapsed*scale);
    elapsed+=n;
    return Math.min(240,Math.max(3,Math.round(elapsed*scale)-start));
  });
  while(sum(lengths)>maxDuration)lengths[lengths.indexOf(Math.max(...lengths))]--;
  const fit=lengths.some((v,i)=>v!==frames[i]);
  return {lengths,fit,key:(fit?'fit.':'exact.')+board};
}

export function boardStages(db,p,board){
  return db.prepare(`SELECT s.id,s.take,s.number,json_extract(s.settings,'$.title') AS title,
      s.version_id,l.version_id IS NOT NULL AS pinned,d.id AS rehearsal,d.number AS rehearsalNumber
    FROM performance_board r JOIN performance_scene s ON s.id=r.scene
    JOIN figure_take f ON f.id=s.take
    LEFT JOIN project_library_version l ON l.version_id=s.version_id AND l.project_id=f.project_id
    LEFT JOIN performance_rehearsal d ON d.scene=s.id AND d.number=(SELECT max(n.number) FROM performance_rehearsal n WHERE n.scene=s.id)
    WHERE r.board=? AND r.version=1 AND f.project_id=?
    ORDER BY s.rowid DESC`).all(board,p);
}

export function linkedBoard(db,p,id){
  return db.prepare(`SELECT r.board FROM performance_board r JOIN storyboard b ON b.id=r.board
    WHERE r.scene=? AND b.project_id=?`).get(id,p)?.board;
}

function readBoard(db,p,board){
  const row=db.prepare(`SELECT s.content,coalesce(c.first,f.first) AS a,coalesce(c.middle,f.middle) AS b,
      coalesce(c.last,f.last) AS c FROM storyboard_version s JOIN storyboard b ON s.storyboard_id=b.id
    LEFT JOIN chapter_storyboard c ON c.storyboard_id=b.id
    LEFT JOIN short_storyboard f ON f.storyboard_id=b.id
    WHERE b.project_id=? AND b.id=? AND s.version=1`).get(p,board);
  check(row);
  const {title,format,shots}=JSON.parse(row.content);
  const frames=[row.a,row.b,row.c];
  const {lengths,fit,key}=stageTiming(board,frames);
  check(shots?.length===3);
  let offset=0;
  const cues=shots.map(({title,picture,notes},i)=>{
    const start=offset;
    offset+=lengths[i];
    return {title,picture,notes,original:frames[i],start,end:offset};
  });
  return {board,key,title,format,fit,cues};
}

export function stagedBoard(db,p,id){
  const board=linkedBoard(db,p,id);
  return board?readBoard(db,p,board):null;
}

export function boardSetup(db,p,key){
  check(typeof key==='string'&&/^(fit|exact)\.[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(key));
  const source=readBoard(db,p,key.split('.')[1]);
  check(source.key===key);
  const plan=coverage(true);
  plan.format=source.format==='portrait'?'tall':'wide';
  plan.b.delay=source.cues[1].start;
  for(const [i,cue] of source.cues.entries())plan.shots[i].frames=cue.end-cue.start;
  return {source,plan:readStage(plan,true)};
}

// A new board owns the cuts and the crop. Never carry over a line,
// cue, camera move or hidden direction from the earlier performance.
export function matchStage(record,source){
  const {plan,cast}=record,pair=cast.length===2;
  const copy=coverage(pair,plan.light);
  copy.format=source.format==='portrait'?'tall':'wide';
  for(const key of ['set','marks','gap','style','site','plate','piece']){
    if(plan[key]!==undefined)copy[key]=plan[key];
  }
  for(const side of pair?['a','b']:['a']){
    const actor=plan[side];
    copy[side]={...actor,delay:side==='a'?0:source.cues[1].start};
  }
  for(const [i,cue] of source.cues.entries())copy.shots[i].frames=cue.end-cue.start;
  return readStage(copy,pair);
}

export function retainBoard(db,p,id,key,existing){
  const board=key===undefined?undefined:boardSetup(db,p,key).source.board;
  if(existing)check(linkedBoard(db,p,id)===board);
  else if(board)db.prepare('INSERT INTO performance_board(scene,board,version) VALUES(?,?,1)').run(id,board);
}
