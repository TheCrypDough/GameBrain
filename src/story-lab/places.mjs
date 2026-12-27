import {StudioError} from '../studio-fields.mjs';
import {validPlaces} from './place-rules.mjs';

// Only canonical percentages travel on a private cut link. Board, approval,
// frame, ending order and the action layout together identify the decision.
export function picturePoints(spots) {
  if (spots === undefined) return;
  if (typeof spots === 'string' && /^m\d\d-\d\d-\d\d-\d\d$/u.test(spots)) {
    const [x,y,u,v] = spots.slice(1).split('-').map(Number);
    const points = [[x,y],[u,v]];
    if (validPlaces(points)) return points;
  }
  throw new StudioError('Place both actions on the picture, at least 30% apart on one axis.');
}

export function spotFields(spots) {
  return picturePoints(spots) ? {spots} : {};
}

export function spotParts(cut) {
  return picturePoints(cut.spots) ? [cut.spots] : [];
}

export function splitPlaces(parts) {
  if (parts.length===1 || parts.length===3)
    return {pair:parts.slice(0,-1),...spotFields(parts.at(-1))};
  return {pair:parts};
}
