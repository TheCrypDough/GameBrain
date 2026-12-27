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

export function filmSelection(cut){
  const ids=endingIds(cut);
  return ids.length?{endingA:ids[0],endingB:ids[1]}:{};
}
