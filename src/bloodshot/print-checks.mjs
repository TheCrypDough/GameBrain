// A printed-choice rehearsal has a fixed control scheme. Preserve the
// team's normal handoff fields, with specific, runnable trials for this player.
export const practiceJobs={
  'onboarding-designer':['inkLesson','Choose a visible cue for an enabled action. Plan when to offer help and when to take it away.'],
  'playability-specialist':['inkChance','Use the active frames and misses to choose a timing to try. Describe what to compare.'],
  'player-researcher':['inkStudy','Ask a neutral question without revealing the solution. Keep observations separate from guesses.'],
  'accessibility-qa-specialist':['inkAccess','Plan a muted keyboard trial and a comparison with a second route using only the supplied controls.']
};
export function practiceShape(role,job){
  if(!Object.hasOwn(practiceJobs,role))return;
  const [shape,task]=practiceJobs[role];
  if(job===task)return shape;
}

function pick(key,label,choices){
  return [key,label,Math.max(...choices.map(c=>c.length)),'Choose one. '+choices.join(' / '),choices];
}
const check=choices=>pick('check','Try this',choices);
const next=choices=>pick('handoff','Next question',choices);
export const alternatives=['Use every available frame','Use the longest stretch','Wait for the last stretch','Keep the current timing'];

export const practiceForms={
  inkLesson:[
    pick('lesson','First cue',['Watch for the action button to light up.','Pause and look for the print.','You can wait for a different ending.']),
    pick('hint','If they hesitate',['Point out the button after an early tap.','Offer a paused retry after a miss.','Leave the first attempt unaided.']),
    ['fade','Unaided attempt',150,'Suggest one behavior to watch on a retry without the cue. No additional controls.'],
    check(['Begin with the sound off.','Try one early tap.','Compare a pause with normal playback.']),
    next(['Can a player tell when to act?','Is it clear that waiting works?','Does the prompt compete with the picture?'])
  ],
  inkChance:[
    pick('attempt','First attempt',['Try the moving ink.','Try the action button.','Wait until the movie ends.']),
    ['observe','Signs of confusion',150,'Choose one behavior to watch for given the count of inactive taps and misses. Avoid assuming intent.'],
    pick('replay','Timing to try',alternatives),
    check(['Count early taps on the next attempt.','Compare misses with button answers.','Watch for a deliberate pass.']),
    next(['Is the timing predictable?','Are the two endings distinguishable?','Can a player recover from a miss?'])
  ],
  inkStudy:[
    pick('task','First question',['What do you think will happen next?','What, if anything, would you like to do here?','What changed while you watched?']),
    ['observation','Follow-up',160,'Ask one neutral follow-up question about an observable action. Avoid naming the intended solution.'],
    pick('limits','Limits',['A miss does not tell us why someone tapped.','Waiting could be deliberate or accidental.','One rehearsal cannot establish a fair time limit.']),
    check(['Ask before giving a hint.','Compare two unaided attempts.','Watch the first attempt without interrupting.']),
    next(['Can someone act without a pointer?','Does the experience work with sound off?','What happens if a player needs more time?'])
  ],
  inkAccess:[
    pick('task','Keyboard with sound off',[
      'Pause, scrub to a playable frame, Tab to the action and press Enter.',
      'Tab to Let it pass and press Enter. Replay, pause on active ink and select the action with Enter.'
    ]),
    pick('matrix','Compare with',['Tap solid active ink.','Let the movie finish.','Press the enabled action button.']),
    pick('failure','Record a failure if',['A miss triggers an answer.','An enabled button cannot be reached by keyboard.','A paused active frame cannot be answered.','An inactive tap changes the outcome.']),
    check(['Use Tab to reach the timeline and arrows to scrub.','Try Skip ending after a choice with a film.','Compare the text after answering with the text after passing.']),
    next(['Can someone distinguish both outcomes without sound?','Does a pause give enough time to answer?','Can the choice be replayed using only keys?'])
  ]
};
