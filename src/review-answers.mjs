export function reviewAnswers(db,p,subjectPattern,version,mission=null){
  // A reply from a private consultation appears only after the creator
  // shares it on Canvas. Keep other versions and views separate.
  return db.prepare(`SELECT t.specialist AS author,r.answer AS body,
      t.input ->> '$.specialistWork.roleId' AS role,COALESCE(t.input ->> '$.canvasQuestion.part.kind',
        CASE WHEN (t.input ->> '$.specialistWork.creatorHandoff.staging')=1 THEN 'staging' END) AS kind,
      t.mission_id AS mission,d.subject
    FROM creative_discussion d JOIN mission m ON m.id=d.mission_id AND m.project_id=d.project_id
    JOIN mission_task t ON t.mission_id=m.id JOIN mission_run r ON r.task_id=t.id
    LEFT JOIN specialist_message c ON c.mission_id=m.id
    WHERE m.project_id=? AND d.subject GLOB ? AND d.version=? AND (? IS NULL OR m.id=?)
      AND r.state='completed' AND r.answer IS NOT NULL AND (c.id IS NULL OR c.shared_at IS NOT NULL)
    ORDER BY m.rowid DESC,t.position LIMIT 12`).all(p,subjectPattern,version,mission,mission);
}
