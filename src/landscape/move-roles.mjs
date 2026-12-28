import {moveFields} from './move-design.mjs';

export const moveShapes={
  'film-director':'flightIntent',
  'storyboard-artist':'flightFrame',
  'cinematographer':'flightGlass',
  'blender-camera-and-shots-specialist':'flightPath',
  editor:'flightPace'
};
function pick(key,why){
  const [label,table]=moveFields[key],options=Object.values(table);
  return [key,label,Math.max(...options.map(v=>v.length)),why+' Use one label exactly. '+options.join(' / ')+'.',options];
}
export const moveForms={
  flightIntent:[
    pick('subject','Choose one position on the playable route to anchor this shot.'),
    ['beat','Dramatic beat',158,'Say what a viewer should realize from this shot. Describe a visual target to check, without assuming it is already visible.']
  ],
  flightFrame:[
    pick('direction','Choose where the camera looks. Open view selects a heading on the real terrain.'),
    pick('height','Choose an elevation relative to the land.'),
    ['edge','Staging cue',157,'Explain what should enter or leave the frame near the chosen stop.']
  ],
  flightGlass:[
    pick('lens','Choose the opening focal length. A smaller number frames more of the world.'),
    pick('finish','Choose how wide the last frame should feel.'),
    ['scale','Scale cue',145,'Explain how the relationship of the subject and its surroundings should change.']
  ],
  flightPath:[
    pick('travel','Choose one camera movement that follows the chosen point.'),
    pick('speed','Choose the movement curve.'),
    ['clearance','Clearance cue',145,'Tell the operator where to inspect the path for an obstruction or a distracting perspective change.']
  ],
  flightPace:[
    pick('seconds','Pick a length for this single shot.'),
    ['exit','Cut cue',157,'Give a visible cue for the cut and a next shot or a return to play.']
  ]
};

function setting(shape,key,text){
  if(!Object.hasOwn(moveForms,shape)||!moveForms[shape].some(row=>row[0]===key&&row[4]?.includes(text)))return null;
  const table=moveFields[key][1];
  return {control:key,value:Object.keys(table).find(id=>table[id]===text)};
}
export const moveContract={forms:moveForms,shapes:moveShapes,setting};
