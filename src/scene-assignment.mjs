import {gameAssignment} from './game-assignment.mjs';

// Select the exercise only when the creator supplies the relevant problem.
// A solo film assignment can precede footage, clocks and even casting.
const direct={
  test:'Check the first and last images. What should the audience notice, and what action makes that clear?',
  method:'Make the creator’s intended action readable. Stage the subject against the existing surroundings. Use framing, movement or light to lead the eye. Preserve the stated visibility, performers and event order.'
};
const edit={
  test:'Choose a cut on a visible action or sound and describe what changes across it. Check continuity at the join.',
  method:'Edit the described action. Name what leads into the cut and the first image or sound after it. Distinguish a proposed duration from measured footage. Keep the requested reveal and continuity.'
};
const conceal=/\b(?:hide|hides|hiding|hidden|conceal\w*|unseen|unnoticed|unaware|secret\w*|miss(?:es|ed)?|unbeknownst|(?:must|should|can) (?:not|never) (?:see|notice|know)|(?:cannot|can't|doesn.t|won.t) (?:see|notice|know))\b/iu;
const witness=/\b(?:witness(?:es)?|eavesdropper|onlooker|bystander|observer|other (?:actor|character|person|performer)|second (?:actor|character|person|performer))\b/iu;
const placement=/\b(?:offset|placements?|occurrences?|source (?:cue|frame|mark(?:er)?)|timeline frame|reorder\w*)\b/iu;
const clock=/\b(?:fps|frames?|timecodes?|duration|seconds?|timelines?|markers?|edit list)\b/iu;
export function sceneAssignment(role,request,related){
  if(role==='film-director')return witness.test(request)&&conceal.test(request)?undefined:direct;
  if(role==='editor')return placement.test(request)&&clock.test(request)?undefined:edit;
  return gameAssignment(role,request,related);
}
