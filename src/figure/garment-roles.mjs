import {draped,weaves,suits} from './recipe.mjs';
import {actorForms,actorSetting} from './roles.mjs';

// A cloth pass can reuse the animator and rigger's exact editor formats.
// Three other contributors choose the cut, its weight and the air around it.
export const drapeShapes={
  'fashion-and-costume-designer':'movingCut',
  'cloth-and-deformation-specialist':'movingWeave',
  'wind-systems-specialist':'movingAir',
  'rigging-specialist':'stageContact',animator:'stageMovement'
};
const cuts=Object.fromEntries(Object.entries(suits).filter(([id])=>draped(id)));
const directions=new Map([[-100,'Strong left'],[-60,'Left'],[-25,'Light left'],
  [0,'Still air'],[25,'Light right'],[60,'Right'],[100,'Strong right']]);
function menu(key,label,note,choices){
  return [key,label,Math.max(...choices.map(v=>v.length)),note+' Choose '+choices.join(', ')+'.',choices];
}
export const drapeForms={
  movingCut:[
    menu('cut','Moving garment','Which free edge will tell the story?',Object.values(cuts)),
    ['anchor','Anchor and hem',172,'Name the fixed point and the moving edge to watch during the action. Keep the established palette.']
  ],
  movingWeave:[
    menu('weight','Fabric weight','Silk catches air easily, twill has a moderate response and heavy wool stays closer.',Object.values(weaves)),
    ['bend','Drape direction',174,'Name a pose and how the free edge should trail, fold or settle.'],
    ['clearance','Contact check',152,'Point out one likely intersection to inspect in profile. Suggest a correction for the Blender artist.']
  ],
  movingAir:[
    menu('wind','Crosswind','Use screen directions as seen from the front of the actor. Left is negative. Wind turns with the actor.',[...directions.values()]),
    ['air','Wind cue',162,'Explain the direction and strength. Distinguish crosswind from the effect of a stride.']
  ]
};

function setting(shape,key,value){
  if(Object.hasOwn(actorForms,shape))return actorSetting(shape,key,value);
  if(!Object.hasOwn(drapeForms,shape)||!drapeForms[shape].some(row=>row[0]===key&&row[4]?.includes(value)))return null;
  if(key==='wind')return {control:'breeze',value:[...directions].find(([,title])=>value===title)[0]};
  const table=key==='cut'?cuts:weaves;
  return {control:key==='cut'?'suit':'weave',value:Object.keys(table).find(id=>table[id]===value)};
}
export const drapeContract={forms:{...actorForms,...drapeForms},shapes:drapeShapes,setting};
