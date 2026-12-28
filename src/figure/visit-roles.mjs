import {StudioError} from '../studio-fields.mjs';
import {visitOptions,validRule} from './visit-rules.mjs';

// Keep the game and the five individual reply contracts on the same menu.
export const visitShapes={
  'gameplay-designer':'visitGoal',
  'npc-behavior-engineer':'visitResponse',
  'live-ai-character-engineer':'visitMemory',
  animator:'visitGesture',
  'controls-designer':'visitControls'
};
export const visitPasses=[
  ['gameplay-designer','task','npc-behavior-engineer'],
  ['gameplay-designer','task','live-ai-character-engineer'],
  ['npc-behavior-engineer','after','animator'],
  ['npc-behavior-engineer','after','controls-designer']
];
function pick(key,description){
  const [label,options]=visitOptions[key];
  const choices=Object.values(options);
  return [key,label,Math.max(...choices.map(v=>v.length)),description+' Choose one of '+choices.join(', ')+'.',choices];
}
export const visitForms={
  visitGoal:[pick('task','Decide if the player needs to go somewhere before the promise counts.')],
  visitResponse:[
    pick('after','Make a remembered promise visible on return.'),
    pick('gap','Allow enough space if they walk together.')
  ],
  visitMemory:[pick('forget','Choose what clears a promise, beyond reset, reload or asking to forget.')],
  visitGesture:[
    pick('hello','Act the welcome before dialogue.'),
    pick('refusal','Show a refusal without revealing the secret.')
  ],
  visitControls:[
    pick('approach','Decide whether the first meeting starts automatically within reach.'),
    pick('pace','If the player runs ahead, should the companion run to catch up?')
  ]
};
export function visitLocks(selected){
  if(!selected||typeof selected!=='object'||Array.isArray(selected))throw new StudioError('Review the NPC decisions.');
  const rows=[];
  for(const [key,value] of Object.entries(selected)){
    if(value==='')continue;
    const owner=Object.entries(visitShapes).find(([,shape])=>visitForms[shape].some(row=>row[0]===key));
    if(!owner||!validRule(key,value))throw new StudioError('Choose one answer from each menu or leave it to the team.');
    rows.push([owner[0],key,visitOptions[key][1][value]]);
  }
  return rows;
}

export const visitContract={
  forms:visitForms,shapes:visitShapes,
  setting(shape,control,text){
    const row=visitForms[shape].find(([key])=>key===control);
    if(!row)return;
    const value=Object.entries(visitOptions[control][1]).find(([,label])=>label===text)?.[0];
    if(value)return {control,value};
  }
};
