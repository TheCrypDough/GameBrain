import {options} from './track.mjs';

export const earlierRange={
  'first-person-shooter-specialist':'Specify movement speed, field of view and target travel for a practice room.',
  'controls-designer':'Compare turn curves and propose an adjustable sensitivity range.',
  'fictional-attacks-and-weaponry-designer':'Define the fictional tool’s recharge and feedback states.',
  'menu-and-hud-specialist':'Distinguish ready, hit and empty states without relying on color.',
  'accessibility-specialist':'Provide an equivalent low-motion and remappable control option.'
};
export const rangeShapes={
  'first-person-shooter-specialist':'rangeCourse',
  'controls-designer':'rangeAim',
  'fictional-attacks-and-weaponry-designer':'rangePulse',
  'menu-and-hud-specialist':'rangeDisplay',
  'accessibility-specialist':'rangeComfort'
};
function option(key,description){
  const [label,list]=options[key],values=list.map(String);
  return [key,label,Math.max(...values.map(v=>v.length)),description+' Pick '+values.join(', ')+'.',values];
}
export const rangeForms={
  rangeCourse:[
    option('pace','Walking speed in meters per second.'),
    option('fov','Vertical field of view without zoom.'),
    option('motion','Choose the movement of floating beacons.'),
    ['sight','First-person loop',152,'Teach the first movement, aim, pulse and result.'],
    ['camera','Camera response',144,'Explain what stays readable when the player changes direction.']
  ],
  rangeAim:[
    option('turn','Degrees of rotation per 100 pixels of drag. Higher means faster.'),
    option('curve','Precision makes small stick movements turn more slowly.'),
    ['drill','Controller drill',156,'Compare a pointer and a stick at different look speeds.']
  ],
  rangePulse:[
    option('recharge','Choose how long the light projector takes to refill after one pulse.'),
    ['rhythm','Pulse rhythm',156,'Describe the rhythm from a miss to the next pulse. Use only this fictional tool.']
  ],
  rangeDisplay:[
    option('reticle','Choose the center aim mark.'),
    option('feedback','Detailed includes a minimap and direction hint. Compact keeps the charge and counters.'),
    ['cue','Readability',150,'Explain how to recognize a hit and a recharge without color.']
  ],
  rangeComfort:[
    option('comfort','Choose Steady for no head motion or Bob for gentle head motion when walking.'),
    ['access','Accessible control',156,'Use the actual look speed, key remapping and steady camera options to propose a low-motion setup.']
  ]
};
export function rangeSetting(shape,key,value){
  if(!rangeForms[shape]?.find(row=>row[0]===key)?.[4]?.includes(value))return null;
  return {control:key,value:typeof options[key][1][0]==='number'?Number(value):value};
}
