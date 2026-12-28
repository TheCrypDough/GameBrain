// Public behavior options for one scripted encounter. Only the stable keys
// travel with the game. Neither a prompt nor a private note is a rule.
const responses={greet:'Wave hello',guard:'Raise guard',jump:'Jump',still:'Stand still'};
export const visitOptions={
  after:['When they remember you',{follow:'Walk with the player',...responses}],
  task:['Before the return line',{none:'Take their word',one:'Reach one beacon',two:'Reach two beacons'}],
  forget:['Clear the promise',{reset:'Only on reset or request',once:'After one return',interrupt:'On interruption',offline:'When offline'}],
  gap:['Walking distance',{normal:'Two steps',close:'One step',wide:'Three steps'}],
  pace:['When you run ahead',{catch:'Run to catch up',walk:'Keep walking'}],
  approach:['First meeting',{manual:'Wait for Talk',auto:'Start within reach'}],
  hello:['First gesture',responses],
  refusal:['On refusal',responses]
};
export const visitDefaults={
  after:'follow',task:'none',forget:'reset',gap:'normal',pace:'catch',approach:'manual',hello:'greet',refusal:'guard'
};
export function validRule(key,value){
  return typeof value==='string'&&Object.hasOwn(visitOptions,key)&&Object.hasOwn(visitOptions[key][1],value);
}
export function relevantRule(key,rules,memory){
  if(['approach','hello','refusal'].includes(key))return true;
  return memory&&(!['gap','pace'].includes(key)||rules.after==='follow');
}
export function gameRules(selection){
  return Object.fromEntries(Object.keys(visitDefaults).map(key=>[key,selection[key]]));
}
