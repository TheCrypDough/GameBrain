// The Studio accepts data only. The playing rules are assembled locally.
export const makerShapes={
  'crafting-designer':'recipe',
  'game-economy-designer':'supply',
  'progression-designer':'advancement',
  'gameplay-systems-engineer':'inventory'
};
export const originalJobs={
  'crafting-designer':'List ingredients, recipe yields and an alternative use for a scarce input.',
  'game-economy-designer':'Trace costs and income for three turns, including sale of leftovers.',
  'progression-designer':'Compare time to unlock on a direct route and one with a detour.',
  'gameplay-systems-engineer':'Specify atomic inventory changes and the result of a duplicate input.'
};
const count=(id,label,meaning,min,max,step=1)=>{
  const choices=Array.from({length:(max-min)/step+1},(_,i)=>String(min+i*step));
  return [id,label,Math.max(1,String(max).length),meaning+' Choose '+choices.join(', ')+'.',choices];
};
export const recipeForms={
  recipe:[
    ['raw','Material',24,'A singular name for the raw item you can gather.'],
    ['part','Part',24,'A distinct intermediate item refined from the raw material.'],
    ['prize','Finished item',24,'A distinct final creation made from parts.'],
    count('cost','Material per part','How many units refining one part consumes.',1,5),
    count('needed','Parts per item','How many parts finishing one item consumes.',1,5)
  ],
  supply:[
    count('start','Starting stock','How much material is already in the bag.',0,6),
    count('yield','Gather amount','How much material a single gather adds.',1,4),
    count('capacity','Material limit','How many units of material fit in the bag.',8,14),
    count('salvage','Recycled material','Material returned by recycling one part.',0,4),
    ['trade','Trade-off',150,'Explain when recycling could help or exploit this economy.']
  ],
  advancement:[
    count('xp','XP per part','Experience for refining one part.',1,10),
    count('unlock','Finishing threshold','XP needed before finishing an item. XP is never spent.',0,40,5),
    count('quota','Finish goal','Number of finished items needed to win.',1,3),
    ['pace','Pacing',155,'Explain one decision the player has while working toward the unlock.']
  ],
  inventory:[
    ['title','Playtest title',60,'Short playable title grounded in the request.'],
    count('space','Part limit','How many parts fit in the bag.',5,9),
    count('spare','Starting parts','How many parts the player begins with.',0,2),
    ['testCase','Boundary case',165,'Describe a specific full inventory or repeated input and the expected state.']
  ]
};
export function choicesFor(shape,key){
  return Object.hasOwn(recipeForms,shape)?recipeForms[shape].find(f=>f[0]===key)?.[4]:undefined;
}
