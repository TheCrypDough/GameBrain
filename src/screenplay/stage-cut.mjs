import {StudioError} from '../studio-fields.mjs';
import {filmMark} from '../director/clock.mjs';
import {shotPath,readScriptSelection} from './shots.mjs';
import {readStage,stageTime} from '../figure/stage.mjs';

// A stage opening and its playable adaptation have two independent
// histories. Match their original author choice, not their titles.
const shared=`FROM screenplay_board b JOIN screenplay_play a
    ON a.decision=b.decision AND a.revision=b.revision AND a.scene=b.scene
    AND a.start=b.start AND a.end=b.end
  JOIN beat_take t ON t.story=a.story JOIN storyboard d ON d.id=b.board AND d.project_id=t.project_id
  LEFT JOIN beat_passage bp ON bp.take=t.id
  LEFT JOIN chapter_storyboard cs ON cs.storyboard_id=b.board
  JOIN screenplay_revision v0 ON v0.id=b.revision AND v0.project=t.project_id
    AND bp.decision IS cs.decision AND bp.start IS cs.start AND bp.end IS cs.end`;
const stages=`JOIN performance_board r ON r.board=b.board
  JOIN performance_scene s ON s.id=r.scene JOIN figure_take f ON f.id=s.take AND f.project_id=t.project_id`;
const changed=()=>{throw new StudioError('Check the script, approved take and pinned stage movie.',409)};

export function stagePlays(db,p,board,lab){
  const path=shotPath(db,p,board);
  if(!path)return null;
  const {current}=readScriptSelection(db,p,path,true);
  const latest=db.prepare(`SELECT t.id ${shared} WHERE b.board=? AND t.project_id=?
    AND t.version=(SELECT max(version) FROM beat_take WHERE story=t.story) ORDER BY t.rowid DESC`).all(board,p);
  const takes=latest.map(({id})=>{
    const take=lab.open(p,id),review=take.reviews[0]?.id;
    return {id,title:take.scene.title,version:take.version,
      review:lab.currentApproval(take,review)?review:null};
  });
  return {path:current?path:null,takes};
}

export function playStages(db,p,id){
  return db.prepare(`SELECT s.id,s.take,s.number,json_extract(s.settings,'$.title') AS title,
    v.version_id IS NOT NULL AS ready ${shared} ${stages}
    LEFT JOIN project_library_version v ON v.project_id=t.project_id AND s.version_id=v.version_id
    WHERE t.id=? AND t.project_id=? ORDER BY s.rowid DESC`).all(id,p);
}

export function stageOpening(db,p,take,cut){
  if(!take)return null;
  const row=db.prepare(`SELECT s.id,s.take,s.number,s.settings,s.partner,v.asset_id,v.size,v.sha256,
      l.version_id IS NOT NULL AS pinned ${shared} ${stages}
    JOIN library_version v ON s.version_id=v.id
    LEFT JOIN project_library_version l ON v.id=l.version_id AND l.project_id=t.project_id
    WHERE t.id=? AND b.board=? AND v.id=? AND t.project_id=?`).get(take,cut.board,cut.version,p);
  if(!row)return null;
  if(!row.pinned)changed();
  const plan=readStage(JSON.parse(row.settings),!!row.partner);
  return stageClip(row,plan,cut.version,cut.frame,0);
}

// These boards describe the same opening, followed by action and result.
// Keep the common opening just once. The edited stage clock determines
// the first frame of the action and the last shot reveals its payoff.
export function stagedEndings(db,p,take,review){
  const rows=db.prepare(`SELECT b.board,b.arm,s.id,s.take,s.number,s.settings,s.partner,json_extract(z.content,'$.title') AS title,
      v.id AS version,v.asset_id,v.size,v.sha256
    FROM choice_storyboard b JOIN beat_review q ON q.id=b.review
    JOIN storyboard_version z ON z.storyboard_id=b.board AND z.version=1
    JOIN beat_take t ON t.id=q.take JOIN storyboard d ON d.id=b.board AND d.project_id=t.project_id
    ${stages}
    JOIN library_version v ON v.id=s.version_id
    JOIN project_library_version l ON l.version_id=v.id AND l.project_id=t.project_id
    WHERE t.project_id=? AND t.id=? AND q.id=? AND q.decision='approve'
      AND q.rowid=(SELECT max(rowid) FROM beat_review WHERE take=t.id)
    ORDER BY s.rowid DESC`).all(p,take,review);
  return rows.map(row=>{
    const plan=readStage(JSON.parse(row.settings),!!row.partner);
    const {frames}=stageTime(plan);
    const fromFrame=plan.shots[0].frames;
    return {...stageClip(row,plan,row.version,frames-1,fromFrame),
      arm:row.arm,board:row.board,title:plan.title||row.title,fromFrame};
  });
}

function stageClip(row,plan,version,frame,from){
  const {frames}=stageTime(plan);
  const mark=filmMark(plan.shots.map(s=>s.frames),frame);
  if(!mark)changed();
  const heard=c=>!c.muted&&c.volume&&c.at<=frame&&(!c.length||c.at+c.length>from);
  const sound=Object.values(plan.sound??{}).some(heard)||!!plan.cues?.some(heard);
  return {...mark,frames,sound,format:plan.format==='tall'?'portrait':'landscape',
    stage:{take:row.take,id:row.id,number:row.number},
    asset:{id:version,size:row.size,sha256:row.sha256},assetId:row.asset_id};
}
