import {reviewQuestions} from '../review-questions.mjs';
import {moments,reactions,readingPath} from './first-reader.mjs';

// The reader identifies a moment, never a play history. A later scene or
// ending cannot be inferred. Test the shared opening as a hypothesis.
const prompts={
  passage:{
    lines:{opening:'Opening'},
    screenwriter:'What single expectation should I ask about after the last sentence, before showing the scene?',
    'narrative-continuity-specialist':'How do I check what the reader already knows against what the opening assumes?',
    'film-director':'What should I check in the first shot with the sound off?',
    'gameplay-designer':'How do I tell whether someone who never read the passage can still choose?'
  },
  film:{
    lines:{opening:'Opening',clue:'Clue',line:'Spoken line'},
    'film-director':'Where would you pause the opening to check whether the eye finds the clue?',
    screenwriter:'How do I test what the audience infers before hearing the line?',
    'narrative-continuity-specialist':'How would you check what the audience knows about the decision before the cut?',
    'gameplay-designer':'What should I compare between watching the film and playing the same choice?'
  },
  handoff:{
    lines:{clue:'Clue',reminder:'After Skip',left:'A',right:'B'},
    'gameplay-designer':'What should I ask a player right after Skip, before they choose?',
    'film-director':'Where should I pause the last shot to see if it leads into the decision?',
    screenwriter:'How do I test whether the reminder gives enough context without giving away an answer?',
    'narrative-continuity-specialist':'What must someone who skipped know that a viewer could learn from the scene?'
  },
  choice:{
    lines:{left:'A',leftValue:'A changes',right:'B',rightValue:'B changes'},
    'narrative-continuity-specialist':'What should I compare after taking both paths to check whether a consequence persists?',
    'gameplay-designer':'How can a player tell that their input changed something?',
    'film-director':'How could I test whether the reaction shot makes the result legible without dialogue?',
    screenwriter:'What would you ask to compare the promise of each choice with its consequence?'
  }
};
function view(store,p,link){
  const {note,take}=store.firstReaders.review(p,link);
  const {scene,version}=take;
  const {lines,...asks}=prompts[note.moment];
  const assembly=[moments[note.moment]+' · '+reactions[note.reaction],
    'Opening scene at 24 fps. Reveal F'+scene.reveal+', control F'+scene.handoff+', reaction '+scene.reaction+' frames.'];
  const focus={
    clear:'Check what worked with a second reader before changing it.',
    surprise:'Distinguish a rewarding surprise from a confusing one.',
    lost:'Find the first missing clue before adding an explanation.'
  }[note.reaction];
  const guidance='One reader. No path reported. '+focus+' Suggest one test of the opening scene and what to look for. Keep author decisions. Do not invent story details.';
  const draft=reviewQuestions([guidance,...assembly],asks);
  const entries=Object.entries(lines);
  const words=entries.map(([key,label])=>label+' · '+scene[key]);
  const selected=reviewQuestions([guidance,...assembly,...words],asks);
  draft.parts.reading={moment:note.moment,reveal:scene.reveal,handoff:scene.handoff,reactionFrames:scene.reaction};
  selected.parts.reading={...draft.parts.reading,
    lines:Object.fromEntries(entries.map(([key,label])=>[key,{label,value:scene[key]}]))};
  return {title:'First reader · '+moments[note.moment],version,assembly,...draft,
    direction:selected.question,selectedParts:selected.parts,link:readingPath(link),reopen:'Return to this response',
    disclosure:'The draft includes one reaction, the selected moment and opening scene timing. You can review and add a few approved scene lines below. The reader’s own words, book passage and private notes stay out of both drafts.'};
}

export const readerReview={
  label:'First reader',
  reference(db,p,link,lab,firstReaders){
    return {version:firstReaders.review(p,link).take.version};
  },
  view
};
