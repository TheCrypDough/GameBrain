import {props,paints,maxDressing} from './stage-dressing.mjs';

export function setRequest({dressing=[]}){
  const counts=new Map();
  for(const object of dressing)counts.set(object.kind,(counts.get(object.kind)??0)+1);
  const inventory=[...counts].map(([kind,n])=>n+' '+props[kind]).join(', ');
  const rest=Object.keys(props).filter(key=>!counts.has(key)).map(key=>props[key]);
  return [
    'Set design. Production sets a rule. Character protects the silhouette. Environment and Props each choose one available edit or keep the set. Look checks finishes.',
    'Explain how to compare your change.',
    'Now on set ('+dressing.length+' of '+maxDressing+') · '+(inventory||'No props yet')+'.',
    ...(rest.length?['Also available · '+rest.join(', ')+'.']:[]),
    'Finishes · '+Object.values(paints).join(', ')+'. Left and right are on the floor plan.'
  ].join('\n');
}

const areas={
  'environment-artist':['door','barrier','arch','window','gate','wall','tree','stone','bench','post'],
  'prop-artist':['chair','table','lamp','stool','books','plant','rug','clock','couch','console','crate']
};

// Only offer a constrained decision when the creator kept the set request
// and its inventory. Never reinsert settings removed from a custom question.
export function setChoices(id,goal,plan){
  if(!Object.hasOwn(areas,id)||!goal.includes(setRequest(plan)))return;
  const objects=plan.dressing??[];
  const options=[id==='environment-artist'?'Keep the layout in place.':'Keep the existing props.'];
  for(const key of areas[id]){
    const name=props[key].toLowerCase();
    if(objects.length<maxDressing){
      for(const side of ['left','right'])options.push('Add one '+name+' on the '+side+'.');
    }
    if(objects.some(o=>o.kind===key))options.push('Remove one '+name+'.');
  }
  return options;
}
