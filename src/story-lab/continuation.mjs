import {StudioError} from '../studio-fields.mjs';

// A new scene can start from one approved decision. Its later takes keep
// that origin. It is still its own story with its own author reviews.
export const continuationSchema=`
  CREATE TABLE IF NOT EXISTS beat_continuation (
    story TEXT PRIMARY KEY REFERENCES beat_take(id),
    review TEXT NOT NULL REFERENCES beat_review(id),
    arm TEXT NOT NULL CHECK(arm IN ('left','right'))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS continuation_source ON beat_continuation(review,arm);
  PRAGMA user_version=165;
`;
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u;
export const afterChoice=(take,review,arm)=>[take,review,arm].join('.');
export function choiceOrigin(open,p,value,history=false){
  const [id,review,arm,...extra]=String(value).split('.');
  if(extra.length||!uuid.test(id)||!uuid.test(review)||!['left','right'].includes(arm))
    throw new StudioError('Choose an approved scene and one action.');
  const take=open(p,id);
  const selected=take.reviews.find(row=>row.id===review&&row.decision==='approve');
  if(!selected)throw new StudioError('Choose an approval for this scene.',409);
  const current=take.latest===id&&take.status==='approved'&&take.reviews[0].id===review&&!take.checks.blocks.length;
  if(!history&&!current)throw new StudioError('The earlier decision changed. Check its author review before continuing.',409);
  const a=take.scene;
  return {after:value,id,review,arm,current,title:a.title,version:take.version,
    actor:a.actor,action:a[arm],result:a[arm+'Value'],reaction:a[arm+'Reply'],later:a[arm+'Later']};
}

export function previousChoice(db,story){
  const prior=db.prepare(`SELECT r.take,c.review,c.arm FROM beat_continuation c
    JOIN beat_review r ON c.review=r.id WHERE c.story=?`).get(story);
  return prior?afterChoice(prior.take,prior.review,prior.arm):null;
}

// Keep the interview, place, source prose, unchosen branch and all local
// identifiers out of the copy the creator can put into a crew brief.
export function nextBrief({actor,action,result,reaction,later},includeCharacter=false){
  return ['The first choice has already happened. Begin after its consequences.',
    ...(includeCharacter?['Main character · '+actor]:[]),
    'Past action · '+action,'Result · '+result,'Reaction · '+reaction,'Last line · '+later,
    'Open on a detail from that last line. Give the main character a new choice with two different costs.'].join('\n');
}
