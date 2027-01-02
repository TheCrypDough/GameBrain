import {StudioError} from '../studio-fields.mjs';
import {confirmedReplyServiceSql} from '../specialist-conversations.mjs';

// Use the private Canvas link, never a title, matching words, date or the
// current crew assignments. A conversation about a different take stays there.
export function sceneDiscussion(db,project,{id,version},key=null){
  return discussionFor(db,project,'beat.'+id,version,key);
}

export function discussionFor(db,project,subject,version,key=null){
  const post=db.prepare(`WITH posts AS (
      SELECT d.rowid AS position,d.mission_id AS mission,
        coalesce('mission.'||d.mission_id,'brief.'||d.brief_id) AS token,
        coalesce(m.goal,b.body) AS body
      FROM creative_discussion d
      LEFT JOIN project_brief b ON b.project_id=d.project_id AND b.id=d.brief_id
      LEFT JOIN mission m ON m.project_id=d.project_id AND m.id=d.mission_id
      WHERE d.project_id=? AND d.subject=? AND d.version=? AND (m.id IS NOT NULL OR b.id IS NOT NULL)
    ), numbered AS (
      SELECT *,lag(token) OVER (ORDER BY position) AS older,lead(token) OVER (ORDER BY position) AS newer
      FROM posts
    ) SELECT token,body,mission,older,newer FROM numbered
    WHERE ? IS NULL OR token=? ORDER BY position DESC LIMIT 1`).get(project,subject,version,key,key);
  if(!post){
    if(key!==null)throw new StudioError('Choose a discussion linked to this take.',404);
    return null;
  }
  // Match Canvas visibility. An incomplete job or unshared conversation is
  // never a reply, even when an agent or model is already assigned.
  const replies=post.mission?db.prepare(`SELECT t.specialist AS author,r.answer AS body,t.id AS sourceTask,
      CASE WHEN (t.input ->> '$.canvasQuestion.part.kind'='script'
          AND t.input ->> '$.canvasQuestion.part.scriptText' IS NOT NULL
          AND t.input ->> '$.canvasQuestion.part.scriptAlternative' IS NULL)
        OR t.input ->> '$.canvasQuestion.part.kind' IN ('cut','reading','mix','join','recut','detail','framing','connection','finish','acting','pitch','variant','starter')
        OR (t.input ->> '$.canvasQuestion.part.kind'='transition'
          AND (t.input ->> '$.specialistWork.roleId'<>'screenwriter' OR t.input ->> '$.canvasQuestion.part.lines'=1))
        THEN t.input ->> '$.specialistWork.roleId' END AS testRole,
      CASE WHEN t.input ->> '$.canvasQuestion.part.kind'='detail'
          AND t.input ->> '$.canvasQuestion.part.playable.words'=1
          THEN coalesce(t.input ->> '$.canvasQuestion.part.playable.terms','[]') END AS lockedTerms,
      CASE WHEN t.input ->> '$.canvasQuestion.part.kind'='script'
          AND t.input ->> '$.canvasQuestion.part.scriptAlternative'=1 THEN 1 END AS alternative,
      ${confirmedReplyServiceSql} AS reply_service
    FROM mission_task t JOIN mission_run r ON r.task_id=t.id
    LEFT JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id AND j.provider='ollama'
    LEFT JOIN specialist_message c ON c.mission_id=t.mission_id
    WHERE t.mission_id=? AND r.state='completed' AND r.answer IS NOT NULL
      AND (c.id IS NULL OR c.shared_at IS NOT NULL)
    ORDER BY t.position`).all(post.mission):[];
  for(const reply of replies)if(!reply.testRole||!/^(?:script|cut|transition|reading|mix|join|recut|detail|framing|connection|opinion|finish|acting|pitch|variant|starter|passlead|draftpair)\./u.test(subject))delete reply.testRole;
  if(!/^(?:connection|opinion|improve|pitch|starter)\./u.test(subject))for(const reply of replies)delete reply.sourceTask;
  for(const reply of replies){
    if(reply.lockedTerms&&subject.startsWith('detail.'))reply.withLines=JSON.parse(reply.lockedTerms);
    delete reply.lockedTerms;
  }
  for(const reply of replies)if(!reply.alternative||!subject.startsWith('script.'))delete reply.alternative;
  return {...post,replies};
}
