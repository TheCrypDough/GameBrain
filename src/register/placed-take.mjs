const same=(row,video)=>video&&row.file===video.id&&row.start_ms===video.start&&row.end_ms===video.end;

export function takeFor(db,project,board,shot){
  if(!shot.video)return null;
  // Matching file names, or even identical trims, do not prove which
  // reference set was chosen. Require uninterrupted explicit placement.
  const row=db.prepare(`SELECT t.id,t.code,t.ordinal,t.file,t.reference_id,t.start_ms,t.end_ms,u.placed,r.id AS decision,
    r.revision,l.id AS recent,l.revision AS latest,l.decision AS status
    FROM shot_take_use u JOIN shot_take_review r ON r.id=u.review_id JOIN shot_take t ON t.id=r.take_id
    JOIN shot_take_review l ON l.take_id=t.id AND l.revision=(
      SELECT max(revision) FROM shot_take_review WHERE take_id=t.id)
    WHERE t.project_id=? AND u.board=? AND u.placed<=? AND t.shot=? ORDER BY u.placed DESC,u.rowid DESC LIMIT 1`)
    .get(project,board.id,board.version,shot.id);
  if(!row||!same(row,shot.video))return null;
  const versions=db.prepare(`SELECT content FROM storyboard_version WHERE storyboard_id=? AND version>? AND version<?`);
  for(const {content} of versions.iterate(board.id,row.placed,board.version))
    if(!same(row,JSON.parse(content).shots.find(s=>s.id===shot.id)?.video))return null;
  return {...row,slate:row.code+'-T'+String(row.ordinal).padStart(2,'0')};
}
