import {StudioError} from '../studio-fields.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {savedPair} from './work.mjs';
import {choiceCrew} from './choice-roles.mjs';
import {choiceKey,choicePath} from './choice-meeting.mjs';

// A review and the editor both resolve this ordered pair from the saved
// piece. No label, value or creative direction comes from the URL.
function resolve(db,p,subject){
  const {piece,plan,from,to,key}=choiceKey(subject);
  const selected=db.prepare(`SELECT o.id,o.plan_id,o.lineage,p.version,c.project_id AS project
    FROM production_output o JOIN production_plan p ON o.plan_id=p.id
    LEFT JOIN production_project c ON c.lineage=o.lineage
    WHERE p.project_id=? AND p.id=? AND o.id=?`).get(p,plan,piece);
  if(!selected)throw new StudioError('Choose a piece from this plan.',404);
  const {comparison,alternatives,genre}=savedPair(db,p,selected,from,to);
  const option=alternatives.find(o=>o.id===key);
  if(!option)throw new StudioError('Choose a changed control from this pair.',404);
  return {version:selected.version,kind:comparison[1].kind,genre,option};
}
export function reviewChoice(db,p,subject){
  const {kind,genre,option,version}=resolve(db,p,subject);
  const {label,asks}=choiceCrew(kind,genre,option);
  const title=label+' · '+option.label;
  const assembly=[title,'Before · '+option.from,'Now · '+option.to];
  const request=reviewQuestions([...assembly,'Start from Now and try only this control. You have settings alone. Suggest a test without claiming to have seen or played the work.'],asks);
  return {...request,title,version,assembly,link:choicePath(subject),reopen:'Compare these saves',
    disclosure:'Only the format, setting, two values and questions are included. The crew can recommend Before, Now or a comparison. You decide which to try.'};
}
export const choiceReview={
  label:'Compare a setting',reference:resolve,
  view:(store,p,subject)=>store.production.choiceReview(p,subject)
};
