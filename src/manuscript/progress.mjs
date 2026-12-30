import {StudioError} from '../studio-fields.mjs';
import {questUses} from '../quest/dependencies.mjs';
import {boardStages,stageTiming} from '../figure/stage-board.mjs';
import {passageEditions} from './edition-links.mjs';

// One approval and one exact occurrence. Never join two selections because
// the same line occurs in both, or assume the newest draft has been approved.
export function passageProgress(db,p,revision,selection,{manuscript,storyLab,storyMovies,chapterFilms,screenplays}){
  const pin=manuscript.passage(p,selection);
  if(pin.revision!==revision)throw new StudioError('Choose the passage in its original chapter.',404);
  const {history,latest,body}=manuscript.open(p,revision);
  const {takes,boards:direct}=manuscript.adaptations(p,selection);
  const quests=questUses(db,p,takes.map(t=>t.id));
  const boards=new Map(),prints=new Map(),stages=new Map(),scenes=[];
  const readBoard=db.prepare(`SELECT s.version,json_extract(s.content,'$.title') AS title,
      (SELECT json_extract(original.content,'$.title') FROM storyboard_version original
        WHERE original.storyboard_id=b.id AND original.version=1) AS originalTitle
    FROM storyboard b JOIN storyboard_version s ON s.storyboard_id=b.id
    WHERE b.project_id=? AND b.id=? ORDER BY s.version DESC LIMIT 1`);
  const reels=db.prepare(`SELECT version_id,
    EXISTS(SELECT 1 FROM project_library_version WHERE project_id=? AND version_id=r.version_id) AS pinned
    FROM (SELECT version_id,storyboard_id FROM chapter_reel UNION ALL SELECT version_id,storyboard_id FROM short_reel) r
    WHERE r.storyboard_id=?`);
  function board(id,scene,review,arm,timed=true){
    const row=readBoard.get(p,id);
    if(!row)return;
    const item={...row,id,scene:scene&&{id:scene.id,title:scene.title,version:scene.version,current:scene.current},review,arm,timed,printed:0,pinned:0};
    if(timed){
      const origin=chapterFilms.origin(p,id,1);
      if(origin?.frames){
        item.stageKey=stageTiming(id,origin.frames).key;
        item.script=origin.script;
        item.stages=boardStages(db,p,id).map(({version_id,pinned,...s})=>{
          const label=(s.title||row.originalTitle)+' · Scene '+s.number;
          stages.set(s.id,{take:s.take,label,scene,review});
          if(version_id)prints.set(version_id,{label,scene,review});
          return {...s,label,print:!version_id?'':pinned?'Pinned film':'Film unpinned'};
        });
      }
      for(const pass of reels.iterate(p,id)){
        item.printed++;
        item.pinned+=pass.pinned;
        prints.set(pass.version_id,{label:row.originalTitle+' · Rehearsal',scene,review});
      }
    }
    boards.set(id,item);
    return item;
  }
  const films=direct.map(({id})=>board(id));
  const cues=db.prepare(`SELECT id,revision,frame,offset,review FROM director_story_cue
    WHERE project_id=? AND take=? AND decision=? AND start=? AND end=? ORDER BY rowid DESC`);
  const filmsOf=db.prepare(`SELECT version_id,review FROM beat_film WHERE take=?
    UNION ALL SELECT version_id,review FROM beat_route_film WHERE take=?`);
  for(const item of takes){
    const {id,version}=item;
    const take=storyLab.open(p,id);
    const {scene,status,reviews}=take;
    const approvals=new Set(reviews.filter(r=>r.decision==='approve').map(r=>r.id));
    const current=storyLab.currentApproval(take,reviews[0]?.id)?reviews[0].id:null;
    const row={id,version,title:scene.title,latest:take.latest===id,current,approvals,status,
      opening:scene.opening,clue:scene.clue,control:scene.handoff,left:scene.left,right:scene.right,
      quests:quests.get(id)??[],cues:cues.all(p,id,pin.decision,pin.start,pin.end),renders:0};
    if(take.board)row.board=board(take.board.id,row,take.board.review,null,false);
    row.choices=chapterFilms.forTake(p,id).map(x=>board(x.board,row,x.review,x.arm)).filter(Boolean);
    for(const film of filmsOf.iterate(id,id)){
      row.renders++;
      prints.set(film.version_id,{label:'Scene render',scene:row,review:film.review});
    }
    scenes.push(row);
  }
  const editions=passageEditions(db,p,scenes,boards,prints,storyMovies,stages);
  return {pin,line:body.slice(0,pin.start).split('\n').length,latest,latestVersion:history[0].version,
    films,scenes,editions,scripts:screenplays.uses(p,pin)};
}
