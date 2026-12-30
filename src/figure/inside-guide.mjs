import {coachMoment,offerSettings} from '../workspace/guide-settings.mjs';
import {playCoach} from '../workspace/play-coach.mjs';

// Build the same short facts for the local exercise and any question the
// creator explicitly chooses. Never put the cast, lines or pin IDs here.
export function reading(run){
  if(!run?.entry)return;
  const facts=[run.entry];
  if(run.talk)facts.push(run.returned?'returned after promise':run.promise?'promise made':run.met?'met':'no meeting');
  if(run.locked)facts.push(run.locked+' locked');
  if(run.chosen)facts.push(run.chosen+' chosen');
  if(run.finished)facts.push('ending reached');
  return ['Playtest',facts.join(' · ')];
}

export function choices(run){
  if(!run)return {};
  return {Actor:run.slot.toUpperCase(),Frame:run.at,Meeting:run.talk?'on':'off',
    ...(run.talk?{'Path on return':run.gate==='none'?'both already open':run.gate,
      'Spoken lines':run.voiced+' of 4'}:{}),Sound:!run.audible?'none':run.muted?'muted':'on'};
}

function exercise(run){
  if(run?.promise&&!run.returned)return ['npc-behavior-engineer','Playable film',
    'Step away and return to the other actor. The promise only pays off on the next visit. Restart and leave without the promise to compare.',
    'What should change on the second visit, and how can I test it without giving away the result?'];
  if(run?.returned)return ['dialogue-specialist','Playable film',
    'Listen to the return. Can you tell what changed without looking at the buttons? Try the other route without making a promise.',
    'Give me one way to let the player infer the consequence through dialogue.'];
  if(run?.locked)return ['npc-behavior-engineer','Playable film',
    'Talk to the other actor. Make the promise, step away and come back. Try the other path as well, without speaking.',
    'How can a new player learn what opens a path and see another way forward?'];
  if(run?.finished)return ['playability-specialist','Playable film',
    'Hold this reading. Restart, enter the other way and try the same action. Could you predict its cost after skipping the opening?',
    'How can I compare the two entrances without changing the choice?'];
  return ['playable-film-assembly-specialist','Playable film',
    'Watch through to the first decision. Open Guide and hold reading A. Restart, take control early, then reopen Guide. Compare what you knew at the same choice.',
    'How can I make the decision clear after Skip and still reward someone who watched?'];
}

export function directHelp(root,observe){
  const compare='Compare the entry and what the character remembered. Could a player still explain the cost of the same action after skipping the opening?';
  coachMoment(root,playCoach(()=>[...exercise(observe()),compare],()=>reading(observe()),()=>choices(observe())));
  offerSettings(root,()=>{
    const run=observe();
    const row=reading(run);
    return [...(row?[row]:[]),...Object.entries(choices(run))];
  });
}
