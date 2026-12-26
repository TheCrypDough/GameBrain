import {sceneFields} from './scene.mjs';
export function beatReview({id,version,scene,impact,checks,location}){
  const assembly=[`Reveal frame ${scene.reveal} · control frame ${scene.handoff} at 24 fps`,
    `${checks.paths.length} completed route checks · ${checks.blocks.length} issues · ${checks.warnings.length} timing or reaction notes`,
    `${impact.changed.length} changes · ${impact.revisit.length} dependent fields to revisit`];
  const focus='Screenwriter, test the motive. Dialogue Specialist, listen for subtext. Continuity Specialist, track knowledge. Film Director and Gameplay Designer, compare the cut with Skip. Return one proposed change with its effect on the next beat. Leave author decisions intact.';
  const set=location?.set;
  if(set)assembly.push(`Control at mark ${set.control}. A to mark ${set.left}, B to mark ${set.right}. Test where to stand after Skip.`);
  const scope=set?'Timing and mark numbers only.':'Timing only.';
  const question=`Story lab v${version}. ${scope} Ask for missing details.\n${assembly.join('\n')}\n${focus}`;
  const chosen=['line','clue','reminder','left','leftLater','right','rightLater'];
  const direction=chosen.map(key=>sceneFields[key][0]+' · '+scene[key]).join('\n')+'\n'+focus;
  return {title:scene.title,version,assembly,question,direction,link:'/story-lab/'+id,reopen:'Open this rehearsal',
    disclosure:(set?'The default draft uses timing, counts and mark numbers. The layout stays here. ':'The default draft uses timing and counts. ')+
      'Only include selected lines after checking them. The private interview, source fact, review notes and prose stay here.',
    crew:['screenwriter','dialogue-specialist','narrative-continuity-specialist','film-director','gameplay-designer']};
}
