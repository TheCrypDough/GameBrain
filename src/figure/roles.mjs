import {bodies,suits,faces,moves,lights} from './recipe.mjs';
import {looks} from '../cast/look.mjs';

// Older animation assignments keep the original craft forms. These IDs
// also distinguish an untouched standard job from a freeform rewrite.
export const earlierJobs={
  'film-director':'Choose the moment of realization and the response the audience should anticipate.',
  'character-modeler':'Preserve the identifying features through the most extreme expression.',
  'rigging-specialist':'Identify face and body controls, deformation risks and contact constraints.',
  'animator':'Time the glance, weight shift, held pose and settle at a stated frame rate.',
  'lighting-artist':'Separate the face and hands from the set throughout the motion.'
};
export const actorShapes={
  'film-director':'stageDirection','character-modeler':'stageModel','rigging-specialist':'stageContact',
  animator:'stageMovement','lighting-artist':'stageLight'
};
function choice(key,label,why,options){
  const choices=Array.isArray(options)?options:Object.values(options).map(item=>Array.isArray(item)?item[0]:item);
  return [key,label,Math.max(...choices.map(c=>c.length)),why+' Use exactly one of '+choices.join(', ')+'.',choices];
}
export const actorForms={
  stageDirection:[
    choice('head','Head movement','Pick a single head gesture for the change of mind.',faces),
    choice('expression','Expression','Choose the facial expression the actor holds throughout the take.',looks.expression),
    ['beat','Turning point',190,'What causes the reaction and when should the audience understand it?']
  ],
  stageModel:[
    choice('body','Proportions','Choose a stylized silhouette. Do not infer a person’s identity or features.',bodies),
    choice('suit','Outfit','Select one base garment that suits the action.',suits),
    ['read','Recognition',175,'Name one shape or feature to check in motion. Keep the creator’s character identity intact.']
  ],
  stageContact:[
    choice('power','Intensity (%)','Amount of weight shift for guard and jump, or stride length for run and walk. Standing and waving ignore it. 100 is normal.',
      ['50','65','80','90','100','110','125']),
    choice('travel','Travel','For walk or run, choose Forward for baked travel or In place for game-driven movement. Other gestures stay in place.',['In place','Forward']),
    ['contact','Contact check',170,'Name a joint, a moment to examine and a visible symptom of slipping or pinching.']
  ],
  stageMovement:[
    choice('motion','Gesture','Choose the closest available full-body action.',moves),
    choice('tempo','Speed (%)','100 is normal playback. A lower number slows the actor down.',['50','65','75','85','100','110','125','150']),
    ['timingNote','Timing note',175,'Identify the key pose and explain how the timing supports the brief.']
  ],
  stageLight:[
    choice('light','Lighting','Choose a stage light to shape the performance preview.',lights),
    ['separation','Readability',175,'Give the creator a specific detail to compare in color and in silhouette.']
  ]
};
const code=(options,value)=>Object.keys(options).find(key=>{
  const item=options[key];
  return (Array.isArray(item)?item[0]:item)===value;
});
const controls={
  head:['face',value=>code(faces,value)],expression:['look.expression',value=>code(looks.expression,value)],
  body:['body',value=>code(bodies,value)],suit:['suit',value=>code(suits,value)],
  power:['power',Number],travel:['travel',value=>value==='Forward'],
  motion:['motion',value=>code(moves,value)],tempo:['tempo',Number],light:['light',value=>code(lights,value)]
};

export function actorSetting(shape,key,value){
  const choices=actorForms[shape]?.find(field=>field[0]===key)?.[4];
  if(!choices?.includes(value))return null;
  const [control,parse]=controls[key];
  return {control,value:parse(value)};
}
