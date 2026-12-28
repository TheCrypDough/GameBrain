import {options} from './track.mjs';

// Existing instructions still describe free-form craft replies.
export const earlierPlatform={
  'sidescroller-specialist':'Define the jump arc, early release and camera lead at running speed.',
  'physics-engineer':'Map the arc to collision bounds and a stable simulation step.',
  'level-designer':'Draw three gaps using those bounds, with a safe retry near the third.',
  'controls-designer':'Set a forgiving input buffer and a way to measure late presses.'
};
export const platformShapes={
  'sidescroller-specialist':'levelCamera',
  'physics-engineer':'levelArc',
  'level-designer':'levelRoute',
  'controls-designer':'levelInput'
};

function option(key,prompt){
  const [label,list]=options[key],choices=list.map(String).filter(v=>v!=='Empty');
  return [key,label,Math.max(...choices.map(value=>value.length)),prompt+' Pick '+choices.join(', ')+'.',choices];
}
export const platformForms={
  levelCamera:[
    option('pace','Choose the horizontal pace at full speed.'),
    option('lead','Show this many tiles ahead of center in the direction the runner faces.'),
    ['path','Traversal phrase',156,'Tell the player how to approach a jump and where to look on landing.'],
    ['forgiveness','Timing tolerance',120,'Describe where they could recover after releasing early.']
  ],
  levelArc:[
    option('rise','Maximum height above the starting floor on a held jump.'),
    option('apex','Frames from takeoff to the highest point at 60 Hz.'),
    ['reason','Physical check',150,'Propose a way to check a rising or falling collision.']
  ],
  levelRoute:[
    option('route','Bridges has a ferry and spikes. Islands has frequent gaps. Terraces has stairs.'),
    option('flags','Choose automatic restart points. Middle adds one. Frequent adds three.'),
    option('theme','Apricot is a warm sunset. Moonrise is purple. Rainforest is misty green.'),
    ['read','Landmark',152,'Suggest a landmark to read on approach. Only the starting route is automated.']
  ],
  levelInput:[
    option('edge','Allow one jump for this many frames after running off an edge.'),
    option('buffer','Store a jump pressed this many frames before landing.'),
    ['binding','Touch controls',150,'Show a first-time player how to try the controls with two thumbs.']
  ]
};
export function platformSetting(shape,key,value){
  if(!platformForms[shape]?.find(row=>row[0]===key)?.[4]?.includes(value))return null;
  return {control:key,value:typeof options[key][1][0]==='number'?Number(value):value};
}
