import {StudioError} from '../studio-fields.mjs';
import {reviewQuestions} from '../review-questions.mjs';

const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u;
export const armLabel=arm=>arm==='left'?'A':'B';

// A note follows one action and both approved takes, even if both choices
// lead to the same scene. The unused destination is outside this review.
export function transitionSubject(take,review,arm,destination){
  return ['transition',take,review,arm,destination].join('.');
}
export function parseTransition(subject){
  const [kind,take,review,arm,to,approval,...rest]=String(subject).split('.');
  if(kind!=='transition'||rest.length||!['left','right'].includes(arm)||
     ![take,review,to,approval].every(id=>uuid.test(id)))
    throw new StudioError('Choose an action between two approved scenes.');
  return {take,review,arm,to,approval,subject};
}
export function transitionPath({take,subject},discussion){
  const query=new URLSearchParams({via:subject});
  if(discussion)query.set('discussion',discussion);
  return '/story-lab/'+take+'/transition?'+query+(discussion?'#transition-notes':'');
}

export function readTransition(lab,p,link,{history=false}={}){
  const {take,review,arm,to,approval}=link;
  const first=lab.open(p,take),last=lab.open(p,to);
  function approved(item,key){
    if(!item.reviews.some(r=>r.id===key&&r.decision==='approve'))
      throw new StudioError('Choose the approval belonging to this scene.',409);
    return item.id===item.latest&&item.status==='approved'&&!item.checks.blocks.length&&item.reviews[0].id===key;
  }
  if(first.story===last.story)throw new StudioError('The next scene must be a different scene.',409);
  const a=approved(first,review),b=approved(last,approval);
  if(!history&&(!a||!b))throw new StudioError('An approval changed. Review the current scenes again.',409);
  return {link,first,last,arm,current:a&&b};
}

function view(store,p,link){
  const {first,last,arm}=readTransition(store.storyLab,p,link);
  const a=first.scene,b=last.scene,label=armLabel(arm);
  const assembly=[
    'Choice '+label+' · '+(a.film===arm?'film and play':'play only')+'. Take '+first.version+' into take '+last.version+'.',
    'At 24 fps the first choice is at F'+a.handoff+'. Its reaction lasts '+a.reaction+' frames and its last line lasts '+a.payoff+' frames.',
    'Scene two holds the opening for '+b.reveal+' frames. Skip goes straight to F'+b.handoff+' with a clue and reminder.'
  ];
  const draft=reviewQuestions(['One transition. Timing only. You have not seen or heard the scenes. Give a test without inventing story details.',...assembly],{
    'narrative-continuity-specialist':'Continuity, what fact about choice '+label+' must I check across this cut?',
    screenwriter:'Screenwriter, give me one way to let the next opening imply the consequence instead of repeating it.',
    'film-director':'Film Director, how do I test if the last image has enough time to register before the opening?',
    'gameplay-designer':'Gameplay Designer, how do I check whether someone who skipped both openings can still act on the first decision?'
  });
  const words=reviewQuestions(['Choice '+label+'. Read only these lines. Keep the outcome. No invented facts.',
    'Clue · '+a.clue,'Skip · '+a.reminder,'Action · '+a[arm],'Result · '+a[arm+'Value'],
    'End · '+a[arm+'Later'],'Opening · '+b.opening,'Clue 2 · '+b.clue,'Skip 2 · '+b.reminder],{
    'narrative-continuity-specialist':'Continuity, pick a check to trace one fact across the cut.',
    screenwriter:'Screenwriter, offer a new opening under 130 characters using the last line.',
    'film-director':'Film Director, choose a visual or timing test for these lines.',
    'gameplay-designer':'Gameplay Designer, what might a player miss after the second Skip?'
  });
  draft.parts.transition={lastFrame:a.handoff+a.reaction+a.payoff-1,skipFrame:b.handoff};
  words.parts.transition={...draft.parts.transition,lines:{opening:b.opening,last:a[arm+'Later'],result:a[arm+'Value'],reminder:b.reminder,clue:b.clue}};
  return {title:'Choice '+label+' · Transition',version:first.version,assembly,...draft,
    direction:words.question,selectedParts:words.parts,link:transitionPath(link),reopen:'Return to the transition',
    disclosure:'The standard questions use timing and route labels. To include the selected action, consequence, last line, opening and Skip cues, review the text below and opt in. Manuscript, private notes, layouts and other endings stay here.'};
}
export const transitionReview={
  label:'Scene transition',
  reference(db,p,link,lab){return {version:readTransition(lab,p,link).first.version}},
  view
};
