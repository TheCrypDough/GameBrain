import {StudioError} from '../studio-fields.mjs';
import {takeFor} from '../register/placed-take.mjs';

// One immutable origin per placement. A saved render can still reference
// a clip after removal from the working timeline. Keep the clip key here
// with the cut and pinned version, independent of that mutable row.
export const clipSourceSchema=`
  CREATE TABLE IF NOT EXISTS cut_clip_source (
    clip TEXT PRIMARY KEY,
    cut TEXT NOT NULL REFERENCES content_cut(id),
    video TEXT NOT NULL REFERENCES library_version(id),
    board TEXT NOT NULL,
    version INTEGER NOT NULL,
    shot TEXT NOT NULL,
    take_id TEXT REFERENCES shot_take(id),
    review_id TEXT REFERENCES shot_take_review(id),
    origin TEXT NOT NULL CHECK(origin IN ('storyboard','take')),
    FOREIGN KEY(board,version) REFERENCES storyboard_version(storyboard_id,version),
    CHECK(review_id IS NULL OR take_id IS NOT NULL)
  ) STRICT;
  PRAGMA user_version=284;
`;

export function linkStoryboardClip(db,p,cut,clip,board,shot){
  const take=takeFor(db,p,board,shot);
  db.prepare(`INSERT INTO cut_clip_source VALUES (?,?,?,?,?,?,?,?,'storyboard')`)
    .run(clip,cut,shot.video.id,board.id,board.version,shot.id,take?.id??null,take?.decision??null);
}

// A logged take is an explicit choice, independent of the filename or
// any other take with identical timings. Its review may be historical.
export function collectedTakes(db,p,shots){
  const read=db.prepare(`SELECT t.board,t.version,t.shot,t.stage,t.start_ms AS start,t.end_ms AS end,
    t.code,t.ordinal,r.id AS review,r.revision,r.decision,
    (SELECT max(revision) FROM shot_take_review WHERE take_id=t.id) AS latest
    FROM shot_take t LEFT JOIN shot_take_review r ON r.take_id=t.id AND r.id=?
    WHERE t.project_id=? AND t.file=? AND t.id=?`);
  return shots.map(([file,start,end,take,review])=>{
    if(!take)return null;
    const r=read.get(review,p,file,take);
    if(!r||(r.review??'')!==review||start<r.start||end>r.end)
      throw new StudioError('Use the original logged take and trim inside its source range.',409);
    return {...r,slate:r.code+'-T'+String(r.ordinal).padStart(2,'0')};
  });
}

export function linkCollectedClip(db,cut,clip,shot,source){
  db.prepare(`INSERT INTO cut_clip_source VALUES (?,?,?,?,?,?,?,?,'take')`)
    .run(clip,cut,shot[0],source.board,source.version,source.shot,shot[3],source.review);
}

export function collectedOrder(db,id,clips){
  const choices=new Map(db.prepare(`SELECT s.clip,s.take_id,s.review_id FROM content_clip c
    JOIN cut_clip_source s ON c.id=s.clip AND c.cut_id=s.cut AND s.video=c.version_id
    WHERE c.cut_id=? AND s.origin='take'`).all(id).map(s=>[s.clip,s]));
  return clips.map(c=>{
    const row=[c.version_id,c.start_ms,c.end_ms],source=choices.get(c.id);
    if(source)row.push(source.take_id,source.review_id??'');
    return row;
  });
}

// copyTimeline only receives Studio recipes. Never match by filename,
// timing or array index, even when the same shot appears twice.
export function copyClipSource(db,p,cut,clip,source){
  if(!source.id)return;
  db.prepare(`INSERT INTO cut_clip_source
    SELECT ?,?,s.video,s.board,s.version,s.shot,s.take_id,s.review_id,s.origin
    FROM cut_clip_source s JOIN content_cut c ON c.id=s.cut
    WHERE c.project_id=? AND s.clip=? AND s.video=?`)
    .run(clip,cut,p,source.id,source.version_id);
}

// Use the placement in the saved render, never the order in today's cut.
// Do not assign a direction to repinned or newly inserted material.
export function screeningPlacements(db,p,id){
  const rows=db.prepare(`SELECT s.clip,s.shot,s.video,s.board,s.version
    FROM cut_clip_source s JOIN content_cut c ON c.id=s.cut
    JOIN storyboard b ON b.id=s.board AND b.project_id=c.project_id
    WHERE c.project_id=? AND s.cut=? AND s.origin='storyboard'`).all(p,id);
  return rows.length?new Map(rows.map(r=>[r.clip,r])):null;
}

// Only the signed-in editor asks for these links. Keep them out of
// render recipes, agent inputs, exports and audience-facing previews.
export function clipSources(db,p,cut){
  const rows=db.prepare(`SELECT s.*,b.content,t.code,t.ordinal,t.version AS logged,t.stage,t.reference_id,
    t.start_ms,t.end_ms,r.revision,r.decision,r.mark_ms,
    (SELECT max(revision) FROM shot_take_review WHERE take_id=t.id) AS latest
    FROM content_clip c JOIN cut_clip_source s ON c.id=s.clip AND c.cut_id=s.cut AND c.version_id=s.video
    JOIN content_cut k ON k.id=s.cut JOIN storyboard a ON a.id=s.board AND a.project_id=k.project_id
    JOIN storyboard_version b ON b.storyboard_id=s.board AND b.version=s.version
    LEFT JOIN shot_take t ON t.id=s.take_id AND t.board=s.board AND t.shot=s.shot AND t.file=s.video AND t.project_id=k.project_id
    LEFT JOIN shot_take_review r ON r.id=s.review_id AND r.take_id=t.id
    WHERE c.cut_id=? AND k.project_id=?`);
  const out=new Map();
  for(const row of rows.iterate(cut,p)){
    const {shots}=JSON.parse(row.content),index=shots.findIndex(s=>s.id===row.shot);
    const shot=shots[index];
    if(!shot||row.take_id&&!row.code||row.review_id&&!row.revision)continue;
    if(row.origin==='storyboard'&&shot.video?.id!==row.video)continue;
    const start=row.origin==='storyboard'?shot.video.start:row.start_ms;
    const end=row.origin==='storyboard'?shot.video.end:row.end_ms;
    out.set(row.clip,{
      board:row.board,version:row.version,shot:row.shot,title:shot.title,number:index+1,start,end,
      ...(row.take_id&&{take:row.take_id,logged:row.logged,slate:row.code+'-T'+String(row.ordinal).padStart(2,'0'),
        stage:row.stage,set:row.reference_id,review:row.review_id,revision:row.revision,latest:row.latest,
        decision:row.decision,mark:row.mark_ms==null?null:row.start_ms+row.mark_ms})
    });
  }
  return out;
}
