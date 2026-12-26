import {sceneFields} from './scene.mjs';
import {reviewQuestions} from '../review-questions.mjs';
export function beatReview({id,version,scene,impact,checks,location}){
  const assembly=[`Reveal frame ${scene.reveal} · control frame ${scene.handoff} at 24 fps`,
    `${checks.paths.length} completed route checks · ${checks.blocks.length} issues · ${checks.warnings.length} timing or reaction notes`,
    `${impact.changed.length} changes · ${impact.revisit.length} dependent fields to revisit`];
  const focus='Screenwriter, test the motive. Dialogue Specialist, listen for subtext. Continuity Specialist, track knowledge. Film Director and Gameplay Designer, compare the cut with Skip. Return one proposed change with its effect on the next beat. Leave author decisions intact.';
  const set=location?.set;
  if(set)assembly.push(`Control at mark ${set.control}. A to mark ${set.left}, B to mark ${set.right}. Test where to stand after Skip.`);
  const scope=set?'Timing and mark numbers only.':'Timing only.';
  const draft=reviewQuestions([`Story lab v${version}. ${scope} Ask for missing details. Leave author decisions intact.`,...assembly],{
    screenwriter:'Screenwriter, suggest one way to test whether a change in motive would make both choices believable.',
    'dialogue-specialist':'Dialogue Specialist, ask for one line that would let you test subtext before the decision. Explain what to listen for.',
    'narrative-continuity-specialist':'Narrative Continuity Specialist, propose a test for a clue the character might know too soon or miss after Skip.',
    'film-director':'Film Director, propose a timing adjustment between the reveal and the cut. What should the audience notice?',
    'gameplay-designer':'Gameplay Designer, suggest one check that the player can make an informed choice immediately after Skip.'
  });
  const chosen=['line','clue','reminder','left','leftLater','right','rightLater'];
  const direction=chosen.map(key=>sceneFields[key][0]+' · '+scene[key]).join('\n')+'\n'+focus;
  return {title:scene.title,version,assembly,...draft,direction,link:'/story-lab/'+id,reopen:'Open this rehearsal',
    disclosure:(set?'The default draft uses timing, counts and mark numbers. The layout stays here. ':'The default draft uses timing and counts. ')+
      'Only include selected lines after checking them. The private interview, source fact, review notes and prose stay here.'};
}
