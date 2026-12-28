import {options,names} from './track.mjs';

export const earlierQuest={
  'rpg-specialist':'Give two builds different routes to the same objective.',
  'quest-writer':'Sketch the offer, requirements, refusal, completion and a way back.',
  'npc-writer':'Write one line before the decision and a different line for each outcome.',
  'narrative-systems-designer':'Record the state that survives re-entry and prevents a second reward.',
  'progression-designer':'Check each route against the next objective and its requirements.'
};
export const questShapes={
  'rpg-specialist':'questRoutes',
  'quest-writer':'questChoice',
  'npc-writer':'questReturn',
  'narrative-systems-designer':'questMemory',
  'progression-designer':'questPay'
};
function option(key,guide){
  const [label,values]=options[key],choices=values.map(String);
  return [key,label,Math.max(...choices.map(x=>x.length)),guide+' Pick '+choices.join(', ')+'.',choices];
}
function line(key,guide){return [key,...names[key],guide];}
export const questForms={
  questRoutes:[
    option('cost','Ordinary tool cost. A maker pays one less.'),
    option('favor','Ordinary gift cost. An envoy pays one less.'),
    ['build','Two approaches',170,'Compare the two classes. Neither route may be locked by the offer.']
  ],
  questChoice:[
    line('offer','An in-world invitation to help one of two causes. Ask for a decision.'),
    line('refusal','The keeper replies after the player refuses. Leave a way back. Write only the keeper’s words.'),
    line('first','First action on a button. Start with a verb.'),
    line('second','A different second action on a button. Start with a verb.')
  ],
  questReturn:[
    line('aLine','A short line from the keeper after the first choice. Mention a cost.'),
    line('bLine','A different line from the keeper after the second choice. Give a concrete detail.'),
    ['voice','Voice direction',142,'Describe a change in the keeper’s voice after the decision.']
  ],
  questMemory:[
    option('memory','A visible mark at the place helped by the decision.'),
    line('echoA','Write a final image at the pass that pays off the FIRST decision.'),
    line('echoB','Write a different final image at the pass that pays off the SECOND decision.')
  ],
  questPay:[
    option('xpA','First choice payout.'),
    option('xpB','Second choice payout.'),
    option('gateXP','XP required to leave. Both skills together grant four XP.'),
    ['return','Reward check',158,'Explain whether an extra skill is needed and how to test a return visit.']
  ]
};
export function questSetting(shape,key,value){
  const row=questForms[shape]?.find(item=>item[0]===key);
  if(!row||typeof value!=='string')return null;
  if(row[4]?.includes(value))return {control:key,value:typeof options[key][1][0]==='number'?Number(value):value};
  if(!Object.hasOwn(names,key)||!value.trim()||value.length>row[2]||/[\p{Cc}\u2028\u2029]/u.test(value))return null;
  return {control:key,value};
}
