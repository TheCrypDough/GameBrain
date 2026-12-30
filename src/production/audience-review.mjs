import {StudioError} from '../studio-fields.mjs';
import {campaignLimits} from '../campaign-brief.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {pitchChoice,pitchRoles} from './audience-choices.mjs';
import {formats} from './plan.mjs';

export const pitchSchema=`
  CREATE TABLE IF NOT EXISTS audience_credit (
    study TEXT NOT NULL REFERENCES audience_study(id),
    field TEXT NOT NULL CHECK(field IN ('audience','positioning','goal')),
    task TEXT NOT NULL REFERENCES mission_task(id),
    PRIMARY KEY(study,field)
  ) STRICT;
  PRAGMA user_version=250;
`;

export const pitchReference=`SELECT a.version,a.id,a.audience,a.positioning,a.goal,o.id AS piece,p.id AS plan,
    json_extract(o.spec,'$.kind') AS kind
  FROM audience_study a JOIN production_output o ON o.id=a.output_id
  JOIN production_plan p ON p.id=o.plan_id WHERE p.project_id=? AND a.id=?`;

function fetchPitch(db,p,id){
  const draft=db.prepare(pitchReference).get(p,id);
  if(!draft)throw new StudioError('Choose a saved audience draft from this production.',404);
  return draft;
}

export function pitchPath(draft,token=null){
  return '/production/'+draft.plan+'/'+draft.piece+'/audience?draft='+draft.id+
    (token?'&discussion='+token:'')+'#audience-team';
}

export function pitchReview(db,p,id){
  const draft=fetchPitch(db,p,id);
  const title=formats[draft.kind]+' · First audience';
  const asks=Object.fromEntries(Object.entries(pitchRoles).map(([id,role])=>[id,findSpecialist(id).name+' · '+role.ask]));
  const request=reviewQuestions([title,'No text attached. Offer one idea to try. No release claims.'],asks);
  const version=reviewQuestions([title,'Draft only. No claims.',
    'Who · '+draft.audience,'Show · '+draft.positioning,'Test · '+draft.goal],asks);
  return {title,version:draft.version,...request,assembly:Object.values(asks),
    direction:version.question,selectedParts:version.parts,selectionLabel:'Include the three saved answers',
    link:pitchPath(draft),reopen:'Open this audience draft',
    disclosure:'Start with the format and questions alone, or add your saved answers. Your other drafts, test results and campaign stay out. Separate questions allow one edit per reply.'};
}

export function pitchPost(db,p,id,token){
  const draft=fetchPitch(db,p,id);
  const post=discussionFor(db,p,'pitch.'+id,draft.version,token);
  if(post)for(const r of post.replies)r.pick=pitchChoice(r);
  return post;
}
const expired=()=>{throw new StudioError('Choose an unchanged suggestion from this audience draft.',409)};
export const pitchKeys=Object.keys(campaignLimits);
export const creditKeys=pitchKeys.map(k=>k+'Task');
export function readCredits(data,id){
  const credits=new Map();
  for(const field of pitchKeys)if(data[field+'Task']!==undefined)credits.set(field,id(data[field+'Task']));
  return credits;
}

export function saveCredits(db,p,draft,source,credits,text){
  for(const [field,task] of credits){
    if(!source)expired();
    const row=db.prepare(`SELECT t.mission_id AS mission FROM mission_task t
      JOIN creative_discussion d ON d.mission_id=t.mission_id
      WHERE t.id=? AND d.project_id=? AND d.subject='pitch.'||?`).get(task,p,source);
    if(!row)expired();
    const post=pitchPost(db,p,source,'mission.'+row.mission);
    const pick=post.replies.find(r=>r.sourceTask===task)?.pick;
    if(!pick||pick.field!==field||pick.suggestion!==text[field])expired();
    db.prepare('INSERT INTO audience_credit VALUES (?,?,?)').run(draft,field,task);
  }
}

export function pitchCredits(db,p,study){
  const rows=db.prepare(`SELECT c.field,c.task,t.specialist AS author,t.mission_id AS mission,
    src.id,src.version,o.id AS piece,o.plan_id AS plan
    FROM audience_credit c JOIN audience_study a ON a.id=c.study
    JOIN audience_study src ON src.id=a.source JOIN production_output o ON o.id=src.output_id
    JOIN mission_task t ON t.id=c.task JOIN creative_discussion d ON d.mission_id=t.mission_id
    WHERE c.study=? AND d.subject='pitch.'||src.id AND d.project_id=?`).all(study,p);
  return rows.map(r=>({field:r.field,task:r.task,author:r.author,version:r.version,link:pitchPath(r,'mission.'+r.mission)}));
}
