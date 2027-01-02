import {isDeepStrictEqual} from 'node:util';

export function sameDirection(source,current){
  const selected=current.shots.find(s=>s.id===source.shot.id);
  const look=s=>[s.title,s.picture,s.notes,s.still?.id,s.standIn];
  return Boolean(selected&&source.board.format===current.format&&isDeepStrictEqual(look(selected),look(source.shot)));
}

// A single shot log scan for a selected version or the current project.
// Keep board + shot identity even when two boards share a placement id.
export function shootProgress(db,p,boards,active=true){
  const index=new Map(boards.map(board=>[board.id,{
    board,shots:new Map(board.shots.map(s=>[s.id,{logged:0,keeper:null,code:'',gap:!s.video}]))
  }]));
  if(!boards.length)return index;
  const single=boards.length===1;
  const rows=db.prepare(`SELECT t.board,t.shot,t.id,t.version,t.code,t.ordinal,t.stage,
    t.start_ms,t.end_ms,t.reference_id,r.id AS review,r.decision,
    p.version_id IS NOT NULL AS pinned
    FROM shot_take t
    LEFT JOIN project_library_version p ON p.project_id=t.project_id AND p.version_id=t.file
    LEFT JOIN shot_take_review r ON r.take_id=t.id AND r.revision=(
      SELECT max(revision) FROM shot_take_review WHERE take_id=t.id)
    WHERE t.project_id=?${single?' AND t.board=? AND t.version<=?':''}
    ORDER BY t.board,t.ordinal DESC`);
  const source=db.prepare(`SELECT content FROM storyboard_version WHERE storyboard_id=? AND version=?`);
  const versions=new Map();
  let prior;
  for(const r of rows.iterate(p,...(single?[boards[0].id,boards[0].version]:[]))){
    const entry=index.get(r.board),progress=entry?.shots.get(r.shot);
    if(!progress||r.version>entry.board.version)continue;
    const {board}=entry;
    progress.logged++;
    progress.code=r.code;
    if(!active||!progress.gap||progress.keeper||!r.pinned||r.decision!=='keep')continue;
    if(prior!==board.id){
      versions.clear();
      versions.set(board.version,board);
      prior=board.id;
    }
    if(!versions.has(r.version))versions.set(r.version,JSON.parse(source.get(board.id,r.version).content));
    const original=versions.get(r.version),shot=original.shots.find(s=>s.id===r.shot);
    if(shot&&sameDirection({board:original,shot},board))
      progress.keeper={...r,slate:r.code+'-T'+String(r.ordinal).padStart(2,'0')};
  }
  return index;
}

// Only count clips on each current board. A keeper, a missing pin or
// another version of the same shot never lengthens the running time.
export function shootIndex(db,p,boards){
  const index=shootProgress(db,p,boards);
  const clips=[...new Set(boards.flatMap(b=>b.shots.flatMap(s=>s.video?[s.video.id]:[])))];
  const pins=new Set(db.prepare(`SELECT j.value FROM json_each(?) j JOIN project_library_version p
    ON p.version_id=j.value AND p.project_id=?`).all(JSON.stringify(clips),p).map(r=>r.value));
  const counts={shots:0,clips:0,ms:0,logged:0};
  const sequences=boards.map(({id,version,title,shots})=>{
    const rows=shots.map(({id:shot,title,video},i)=>{
      const {keeper,logged,code}=index.get(id).shots.get(shot);
      const state=video?pins.has(video.id)?'clip':'pin':keeper?'keeper':'gap';
      const ms=state==='clip'?video.end-video.start:0;
      counts.shots++;
      counts.logged+=logged;
      counts.clips+=Number(state==='clip');
      counts.ms+=ms;
      return {title,number:i+1,state,code,logged,ms,slate:keeper?.slate};
    });
    return {id,version,title,rows};
  });
  return {boards:sequences,counts};
}
