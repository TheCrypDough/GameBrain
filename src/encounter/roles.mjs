import {options} from './rules.mjs';
import {signals} from '../figure/signals.mjs';

// Keep the formats promised to saved, pre-editor crew assignments.
export const earlierEncounter={
  'monsters-and-enemies-designer':'Define a creature’s silhouette, motive and warning behavior.',
  'fictional-attacks-and-weaponry-designer':'Write fictional move data for wind-up, active and recovery frames.',
  'action-combat-designer':'Give the player a counter window and a fair cost for missing it.',
  'animator':'Block readable poses for warning, contact and recovery.',
  'encounter-designer':'Stage a safe introduction and a later variation. Keep the exit visible.'
};
export const encounterShapes={
  'monsters-and-enemies-designer':'rivalForm',
  'fictional-attacks-and-weaponry-designer':'rivalTiming',
  'action-combat-designer':'rivalResponse',
  animator:'rivalPose',
  'encounter-designer':'rivalCourse',
  'sound-effects-designer':'rivalSound'
};

function setting(key,instruction){
  const [label,optionsForKey]=options[key],choices=optionsForKey.map(String);
  return [key,label,Math.max(...choices.map(v=>v.length)),instruction+' Choose one of '+choices.join(', ')+'.',choices];
}
const labels=Object.fromEntries(Object.entries(signals).map(([id,[label]])=>[label,id]));
const choices=Object.keys(labels);
export const encounterForms={
  rivalSound:[
    ['signal','Guard cue',Math.max(...choices.map(label=>label.length)),
      'The cue plays once at the start of the valid guard window. Choose one of '+choices.join(', ')+'.',choices],
    ['reason','Listening check',165,'Explain the cue and point to the visible signal that also works with audio off.']
  ],
  rivalForm:[
    setting('creature','Choose one creature silhouette.'),
    setting('glow','Choose the creature signal color.'),
    ['intent','Motive',160,'Connect a visible behavior to a motive. Avoid relying solely on color.']
  ],
  rivalTiming:[
    setting('warning','Set warning frames before contact. The first round gets 30 extra tutorial frames.'),
    setting('impact','Set active frames to stay clear of the marked lanes.'),
    ['timing','Timing reason',170,'Describe one fair dodge at 60 frames per second. A lane change takes 9 frames.']
  ],
  rivalResponse:[
    setting('guard','A guard must start in this many final warning frames. Only one attempt per round.'),
    setting('recovery','Choose the frames to counter after a successful dodge or guard.'),
    ['consequence','Tradeoff',180,'Explain the tradeoff between leaving the lane and guarding. A hit costs one heart and the counter.']
  ],
  rivalPose:[
    setting('pose','Choose the warning pose.'),
    ['acting','Direction',170,'Describe the change from anticipation to release. Read it at small size.']
  ],
  rivalCourse:[
    setting('pattern','First mark one lane. Then Follow targets one, Alternate switches between two and one, Split targets two.'),
    setting('goal','Choose how many successful counters win.'),
    ['learning','Teaching cue',170,'Give the player one practical hint to read the changing challenge.']
  ]
};
export function encounterSetting(shape,key,value){
  if(!encounterForms[shape]?.find(row=>row[0]===key)?.[4]?.includes(value))return null;
  if(shape==='rivalSound'&&key==='signal')return {control:key,value:labels[value]};
  return {control:key,value:typeof options[key][1][0]==='number'?Number(value):value};
}
