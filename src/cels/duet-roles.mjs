import {actions,cast} from './blocking.mjs';
import {palettes} from './study.mjs';
import {angles} from './duet.mjs';
import {timingPlan} from './model.mjs';

export const duetShapes={
  'film-director':'pairIntent',
  'casting-director':'pairCast',
  'color-gradients-specialist':'pairColor',
  'cel-animator':'pairMotion',
  animator:'pairReply',
  editor:'pairCut'
};
const choose=(key,label,values,why)=>[key,label,Math.max(...values.map(v=>v.length)),
  why+' Choose one of '+values.join(', ')+'.',values];
export const names=Object.fromEntries(Object.entries(cast).map(([k,v])=>[k,v.split(' · ')[0]]));
export const colors=Object.fromEntries(Object.entries(palettes).map(([k,v])=>[k,v[0]]));
export const objects={none:'Empty hands',letter:'Letter',orb:'Orb'};
export const movementNames=Object.values(actions);

export const duetForms={
  pairIntent:[
    ['change','Dramatic change',138,'Say what one character does that changes what the other wants. Make it visible without speech.'],
    choose('prop','Prop',Object.values(objects),'A letter or envelope in the brief needs Letter. Choose Empty hands only for a scene without an object.'),
    choose('turn','Turning point',['Middle','Early','Late'],'Place the moment that motivates the reaction.'),
    choose('blocking','Stage movement',['Stay near','Step in','Step apart','Meet and part'],'Bring hands together for an exchange.'),
    choose('possession','Who keeps it',['With first actor','With partner','First to partner','Partner to first'],'If the first actor gives an item to the partner, select First to partner.')
  ],
  pairCast:[
    choose('first','First actor',Object.values(names),'Cast the person who starts the action. Courier is human.'),
    choose('second','Partner',Object.values(names),'Cast the one who responds. Use the other role in the brief.'),
    ['read','Casting cue',112,'Explain how the viewer will tell them apart at a glance.']
  ],
  pairColor:[
    choose('palette','Palette',Object.values(colors),'Light both performers from the same world. Blue hour suits moonlight.'),
    choose('set','Backdrop',['Skyline','Empty stage'],'Use a clean stage for isolated characters or a skyline for a complete frame.'),
    ['contrast','Contrast check',116,'Identify a small shape to check against the background.']
  ],
  pairMotion:[
    ['keys','Action',160,'Describe the action of the first performer in order.'],
    ['timing','Exposure sheet',240,'Give the first performer 3 to 12 playable poses. Hold each drawing long enough to read.'],
    ['cleanup','Continuity',108,'Name a point to keep aligned across the main change.']
  ],
  pairReply:[
    choose('opening','Opening reaction',movementNames,'Before the turning point.'),
    choose('reaction','At the turn',movementNames,'How does the partner answer the first action?'),
    choose('settle','Final reaction',movementNames,'Give the scene a readable ending.'),
    choose('feeling','Reaction expression',['From pose','Alert','Smile','Eyes closed','Focused','Surprised'],'Set the partner’s face during the reaction.'),
    choose('delay','Reaction starts',['Together','Anticipate','Wait a drawing'],'Choose the same, preceding or following drawing.')
  ],
  pairCut:[
    choose('start','Opening camera',Object.values(angles),'Establish who moves first.'),
    choose('during','Camera at the turn',Object.values(angles),'Show the emotional change. A passing object must be visible in a two shot.'),
    choose('end','Last camera',Object.values(angles),'End on the consequence.'),
    ['cut','Cutting cue',118,'Explain what the viewer should notice as the shot changes or holds.']
  ]
};

export function readPairSheet(value){
  const plan=timingPlan(value);
  if(plan.poses.length<3||plan.poses.length>12||plan.poses.some(row=>!movementNames.includes(row.note)))
    throw new Error('Give the first actor 3–12 named movements from Direct poses.');
  return plan;
}
