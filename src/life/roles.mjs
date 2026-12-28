import {options} from './track.mjs';

export const earlierLife={
  '3d-life-simulation-specialist':'Propose two routines, their shared space and one conflicting need.',
  'npc-behavior-engineer':'Resolve a blocked route and a missed reservation without freezing either actor.',
  'character-development-specialist':'Give each person a distinct reaction to the same setback.',
  'database-engineer':'List the clock, relationship and occupancy data to persist together.'
};
export const lifeShapes={
  '3d-life-simulation-specialist':'lifeClock',
  'npc-behavior-engineer':'lifeRoom',
  'character-development-specialist':'lifeReaction',
  'database-engineer':'lifeResume'
};
function option(key,instruction){
  const [label,optionsForKey]=options[key],choices=optionsForKey.map(String);
  return [key,label,Math.max(...choices.map(x=>x.length)),instruction+' Pick '+choices.join(', ')+'.',choices];
}
export const lifeForms={
  lifeClock:[
    option('first','A’s preferred routine.'),
    option('second','B’s preferred routine.'),
    option('hour','Hour of the first appointment, on a 24-hour clock.'),
    ['routine','First conflict',148,'Describe the first competition for a room or the meeting time.'],
    ['recovery','Recovery',148,'Explain what to do after an interruption.']
  ],
  lifeRoom:[
    option('priority','When two people request a room, choose who gets it.'),
    option('retry','Hours before trying a missed appointment again.'),
    option('outage','Choose a one-hour closure or keep every room open.'),
    ['queue','Fallback plan',152,'Explain a useful alternative when a room is busy.']
  ],
  lifeReaction:[
    option('moodA','A’s action after a missed appointment.'),
    option('moodB','B’s action after a missed appointment.'),
    ['drive','Character contrast',160,'Explain what each person is trying to protect.']
  ],
  lifeResume:[
    option('interval','How often to create a rewind point during play.'),
    ['save','Save contents',162,'Describe how a replay restores the appointment, priorities and people together.'],
    ['verify','Restore check',162,'Name a specific next action that should match after loading a save.']
  ]
};
export function lifeSetting(shape,key,value){
  if(!lifeForms[shape]?.some(row=>row[0]===key&&row[4]?.includes(value)))return null;
  return {control:key,value:typeof options[key][1][0]==='number'?Number(value):value};
}
