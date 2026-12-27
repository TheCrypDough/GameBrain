import {spotFields} from './places.mjs';
import {StudioError} from '../studio-fields.mjs';

// Position is meaningful. Swapping the two films is a new review, even
// when the opening, handoff, take and approval have stayed the same.
export const endingKeys=['endingA','endingB'];
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
export function endingIds(cut){
  if(!endingKeys.some(key=>Object.hasOwn(cut,key)))return [];
  const ids=endingKeys.map(key=>cut[key]);
  if(!ids.every(id=>typeof id==='string'&&uuid.test(id))||new Set([cut.version,...ids]).size!==3)
    throw new StudioError('Choose two different rehearsals for the endings. Keep the opening separate.');
  return ids;
}

// The untrimmed three-film preview is private navigation, including
// when returning to revise the choice. It carries no author decision.
export function screenPath(take,cut){
  const {board,version,frame}=cut;
  return '/story-lab/'+take+'/screen?'+new URLSearchParams({board,version,frame:String(frame),...filmSelection(cut),...spotFields(cut.spots)});
}

// Story movies reserve s1 for the opening, s2 for A and s3 for B.
// Labels can repeat. A timed transition and an action are separate notes.
export function endingSide({key,trigger}){
  if(trigger==='button')return key==='s1-s2'?'A':key==='s1-s3'?'B':undefined;
  if(trigger==='wait')return key==='s1-s2-wait'?'A':key==='s1-s3-wait'?'B':undefined;
}

export function filmSelection(cut){
  const ids=endingIds(cut);
  return ids.length?{endingA:ids[0],endingB:ids[1]}:{};
}
