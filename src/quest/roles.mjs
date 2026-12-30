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
    ['build','Two approaches',170,'Only discounts differ. A maker crafts for one less, an envoy recruits for one less. Neither loses access.']
  ],
  questChoice:[
    line('offer','Use the creator’s situation. Name two stakes in the keeper’s own words and let the player decide.'),
    line('refusal','The keeper replies after the player refuses. Leave a way back. Write only the keeper’s words.'),
    line('first','First action on a button. Start with a verb.'),
    line('second','A different second action on a button. Start with a verb.')
  ],
  questReturn:[
    line('aLine','Keeper speaking after the FIRST action. Name what the player did and a tangible cost. Dialogue alone.'),
    line('bLine','Same keeper speaking after the SECOND action. Name a different outcome. No stage directions.'),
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
    ['return','Reward check',158,'What should change when returning twice? The game calculates XP separately. Do not predict totals.']
  ]
};
export function questSetting(shape,key,value){
  const row=questForms[shape]?.find(item=>item[0]===key);
  if(!row||typeof value!=='string')return null;
  if(row[4]?.includes(value))return {control:key,value:typeof options[key][1][0]==='number'?Number(value):value};
  if(!Object.hasOwn(names,key)||!value.trim()||value.length>row[2]||/[\p{Cc}\u2028\u2029]/u.test(value))return null;
  return {control:key,value};
}
