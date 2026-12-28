import {options} from './track.mjs';

export const earlierPatrol={
  'stealth-action-specialist':'Define hidden, suspicious, alert and searching states with transition cues.',
  'map-designer':'Mark two paths, their sight lines, hiding places and a shared exit.',
  'npc-behavior-engineer':'Walk the patrol through a missed sighting and a false alarm.',
  'sound-effects-designer':'Signal rising suspicion and the return to safety. Provide a visual equivalent.'
};
export const patrolShapes={
  'stealth-action-specialist':'patrolDetection',
  'map-designer':'patrolMap',
  'npc-behavior-engineer':'patrolGuard',
  'sound-effects-designer':'patrolHearing'
};
function option(key,hint){
  const [label,values]=options[key];
  const choices=values.filter(v=>v!=='Empty').map(String);
  return [key,label,Math.max(...choices.map(v=>v.length)),hint+' Pick '+choices.join(', ')+'.',choices];
}
export const patrolForms={
  patrolDetection:[
    option('exposure','Continuous sight needed to begin chasing.'),
    option('memory','How long to search the last known area after losing sight.'),
    ['alert','Suspicion cue',144,'Explain the guard’s first warning and how to recognize a full alert.'],
    ['recovery','Recovery',144,'Give one move for breaking sight before contact.']
  ],
  patrolMap:[
    option('route','Docks has open lanes, Gallery has small rooms and Hangar has long warehouse aisles.'),
    option('guards','One guard walks A–B. A second walks C–D.'),
    ['cover','Alternate approach',152,'Explain how the creator could paint a safer path with walls or reeds.']
  ],
  patrolGuard:[
    option('pace','Set walking speed before the guard hears anything.'),
    option('range','Set how far a guard can see in a clear lane.'),
    option('angle','Choose the full width of the view cone.'),
    ['alarm','False alarm',156,'Describe what a player could test with a decoy before approaching a key.']
  ],
  patrolHearing:[
    option('noise','How far a running step carries along an open path.'),
    option('signal','Choose a short noise texture for guard state changes.'),
    ['visible','Visual equivalent',150,'Explain how the question mark, exclamation mark and meter communicate danger without sound.']
  ]
};
export function patrolSetting(shape,key,value){
  if(!patrolForms[shape]?.find(row=>row[0]===key)?.[4]?.includes(value))return null;
  return {control:key,value:typeof options[key][1][0]==='number'?Number(value):value};
}
