import { first, cutoff, rate, pulse, length } from './spare-clock.mjs';

// The handoff contains a practice configuration, never a project or a player
// identity. Anyone can edit a fragment. Rebuild the question from closed
// choices and label it as an example, never as proof of a screening.
export const crew=Object.freeze([
  ['playable-film-assembly-specialist','Playable Film Assembly Specialist',
    'Which event owns the reveal? Give me a check for the last valid choice and one for a viewer who never turns.'],
  ['film-director','Film Director',
    'How could one locked detail in the first shot connect the two sets? Keep the second one invisible to anyone who stays.'],
  ['audio-performance-lead','Audio & Performance Lead',
    'Keep both sounds in the cut. How would you split a two-mix comparison so listeners can repeat the word and locate the reply?'],
  ['gameplay-systems-engineer','Gameplay Systems Engineer',
    'Who owns input if I pause just before a choice, hold a button and come back? How do we avoid applying a second outcome?'],
  ['test-engineer','Test Engineer',
    'What should I try on adjacent frames, including a delayed timer and a duplicate press? How can I tell that exactly one result was committed?'],
  ['accessibility-specialist','Accessibility Specialist',
    'How do we preserve the direction and timing of the reply with the sound off, without naming what is hidden?'],
  ['playability-specialist','Playability Specialist',
    'What do we record on a first try without leading the viewer? Give me an open question to ask afterward.'],
  ['positioning-strategist','Positioning Strategist',
    'Write a one-line invitation about the optional turn during the call. Preserve the surprise.']
].map(row=>Object.freeze(row)));

export function takeCode(state,cut,muted) {
  if(state.phase!=='ended')return;
  const action=state.outcome?.action;
  const mode=state.version==='watch'?'watch':action==='timeout'?'timeout':action+'-'+state.outcome.at;
  return 'spare1-'+mode+(state.unlimited?'-hold':'')+(cut?'-cut':'')+(muted?'-mute':'');
}

export function readTake(code) {
  if(typeof code!=='string')return;
  const m=/^spare1-(?:(watch|timeout)|(turn|stay)-([1-9]\d{1,2}))(-hold)?(-cut)?(-mute)?$/u.exec(code);
  if(!m)return;
  const [,other,decision,frame,hold,cut,mute]=m;
  const at=other==='timeout'?cutoff:other?null:Number(frame);
  if(other?hold:at<first||at>=cutoff)return;
  return {action:other??decision,at,unlimited:!!hold,cut:!!cut,muted:!!mute};
}

export function resultLine(take) {
  if(take.action==='watch')return 'Watch · Window view throughout';
  if(take.action==='timeout')return 'Time ran out · Window view retained';
  return (take.action==='turn'?'Turned around':'Stayed at the window')+' · Frame '+take.at;
}

export function practiceNote(code,role) {
  const take=readTake(code);
  const seat=crew.find(([id])=>id===role);
  if(!take||!seat)return;
  const rule=take.unlimited?
    'In this rehearsal, Play holds on the last choice frame until a decision. There is no timeout.':
    'In timed Play, no choice by frame '+cutoff+' means stay at the window. Record timeout separately from choosing to stay.';
  const prompt=take.unlimited && role==='test-engineer'?
    'How do we check that the hold lasts until a choice and that two quick presses still commit once?':seat[2];
  const takeLine=resultLine(take)+'. '+(take.cut?'Cut on a turn.':'Pan on a turn.')+
    (take.muted?' Sound off at the end.':' Sound enabled at the end.');
  return 'Practice only. The Spare Set is a '+length/rate+'-second scene at '+rate+' fps, counting from frame 0. '+
    'A radio says “Wait.” Two tones answer from behind at frame '+pulse+'. Sound continues in either view. '+
    'Watch faces the window. In Play you can stay or turn during frames '+first+'–'+(cutoff-1)+'. Only turning reveals a matching radio on an empty coat. '+
    rule+'\n\nExample · '+takeLine+' This describes the playback settings only. We have no viewer observations.\n\n'+prompt;
}
