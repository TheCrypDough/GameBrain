import {StudioError} from '../studio-fields.mjs';
import {opinionKey} from './opinion.mjs';

// A credit is an exact relationship between an existing reply and the
// first draft that used its proposed addition. Never search for similar text.
export const writingDirectionSchema=`
  CREATE TABLE IF NOT EXISTS writing_direction (
    reference TEXT PRIMARY KEY REFERENCES writing_reference(id),
    task TEXT NOT NULL REFERENCES mission_task(id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS writing_direction_task ON writing_direction(task);
  PRAGMA user_version=248;
`;

export function directionCredit(db,p,id){
  return db.prepare(`SELECT a.task,t.specialist AS author,t.mission_id AS mission,c.subject,
      b.version AS prior,b.id AS parent
    FROM writing_direction a JOIN writing_reference r ON r.id=a.reference
    JOIN writing_reference b ON b.id=r.parent AND b.project=r.project AND b.thread=r.thread
    JOIN mission_task t ON t.id=a.task
    JOIN creative_discussion c ON c.mission_id=t.mission_id AND c.project_id=r.project
    WHERE r.project=? AND r.id=?`).get(p,id);
}

function stale(){
  throw new StudioError('The proposed direction or its source changed. Open the original reply or edit the guidance yourself.',409);
}

export function checkDirection(db,p,review,task,text,connection){
  const first=review.row;
  const source=db.prepare(`SELECT c.subject,c.mission_id AS mission FROM mission_task t
    JOIN creative_discussion c ON c.mission_id=t.mission_id WHERE t.id=? AND c.project_id=? AND c.version=?`)
    .get(task,p,first.version);
  if(!source)stale();
  const second=source.subject.startsWith('opinion.')&&opinionKey(source.subject);
  if(second?second.id!==first.id:source.subject!=='connection.'+first.id)stale();
  const selected=second?{task:second.task,response:'mission.'+source.mission}:null;
  const work=connection(db,p,review,'mission.'+(second?second.mission:source.mission),selected);
  if(!work?.current||!work.post)stale();
  const discussion=second?work.post.replies.find(x=>x.sourceTask===second.task)?.opinion?.post:work.post;
  const reply=discussion?.replies.find(x=>x.sourceTask===task);
  if(!reply?.reading?.proposal||text!==first.guidance+'\n'+reply.reading.proposal)stale();
}

export function showSavedDirections(db,p,id,post){
  if(!post)return;
  const saved=db.prepare(`SELECT d.task,v.id,v.version FROM writing_reference v
    JOIN writing_direction d ON d.reference=v.id WHERE v.project=? AND v.parent=?`).all(p,id);
  for(const row of saved){
    for(const reply of post.replies){
      if(reply.sourceTask===row.task)reply.saved=row;
      const second=reply.opinion?.post?.replies.find(x=>x.sourceTask===row.task);
      if(second)second.saved=row;
    }
  }
}
