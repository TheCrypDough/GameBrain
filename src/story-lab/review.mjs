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
  const shared=[`Story lab v${version} · ${scope} Keep author decisions.`,assembly[0],
    `${checks.paths.length} routes · ${checks.blocks.length} issues · ${checks.warnings.length} warnings`];
  if(set)shared.push(`Control at mark ${set.control}. A to mark ${set.left}, B to mark ${set.right}.`);
  const draft=reviewQuestions(shared,{
    screenwriter:'Screenwriter, how would you test the motive behind both choices?',
    'dialogue-specialist':'Dialogue Specialist, ask for one line to test subtext. What should I hear?',
    'narrative-continuity-specialist':'Narrative Continuity Specialist, test what the character knows after Skip.',
    'film-director':'Film Director, would you move the cut? Give a frame and reason.',
    'gameplay-designer':'Gameplay Designer, test if the player has a fair choice after Skip.'
  });
  const chosen=['line','clue','reminder','left','leftLater','right','rightLater'];
  const direction=chosen.map(key=>sceneFields[key][0]+' · '+scene[key]).join('\n')+'\n'+focus;
  return {title:scene.title,version,assembly,...draft,direction,link:'/story-lab/'+id,reopen:'Open this rehearsal',
    disclosure:(set?'The default draft uses timing, counts and mark numbers. The layout stays here. ':'The default draft uses timing and counts. ')+
      'Only include selected lines after checking them. The private interview, source fact, review notes and prose stay here.'};
}
