import {studies,defaults,verify} from './checks.mjs';

// Only playable settings travel to the game. Never carry a test run,
// a puzzle solution, a brief or a team message in the standalone player.
const shared={
  puzzle:['initial','target','wiring'],
  tactics:['width','height','start','route','other','warning','blocked','budget'],
  survival:['stock','costs','price','stop'],
  squad:['units','lanes','recall','crossed','delay'],
  runmap:['rooms','seed','reward','keeps'],
  racing:['gates']
};
export const challenges={
  puzzle:'Switch puzzle',tactics:'Turn-based tactics',squad:'Squad orders',
  survival:'Survival trip',runmap:'Roguelike',racing:'Gate race'
};
export const fieldsFor=key=>studies[key].fields.filter(f=>shared[key].includes(f.name));
export function playable(key,settings){
  return {key,settings:Object.fromEntries(shared[key].map(k=>[k,settings[k]]))};
}

export function challenge(key,fields){
  if(!Object.hasOwn(shared,key))throw new Error('Choose a game.');
  const input=fields===undefined?playable(key,defaults(key)).settings:fields;
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==shared[key].length||
    !shared[key].every(k=>Object.hasOwn(input,k)))throw new Error('Check each game setting.');
  // Include a reproducible check in Rule lab, never an invented player history.
  const trial=verify(key,{...input,...(key==='puzzle'?{attempt:''}:key==='racing'?{events:input.gates===2?'A -B R B':'A C -C R'}:{})});
  if(!trial.ok)throw new Error('Choose a solvable puzzle that needs at least one move.');
  const {solution,...facts}=trial.facts;
  return {game:playable(key,trial.settings),settings:trial.settings,facts};
}
