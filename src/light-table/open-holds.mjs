import {checkPace,paceLine,honorsPace} from './held-pace.mjs';
import {readMiniature} from './role.mjs';

// Give the Animator only the open slots. The rate and the held step never
// come back from a model. Longer shoots use position labels to stay within
// the space available for the exposure sheet in a handoff.
export function openHolds(approved){
  const {pace,shared}=approved;
  const {step,hold,fps,count}=checkPace(pace);
  if(approved.revision||approved.fixed?.timing||!shared.split('\n').includes(paceLine(pace)))
    throw new Error('Check the fixed timing against the request.');
  const named=count<=12;
  const indices=Array.from({length:count},(_,i)=>i+1).filter(n=>n!==step);
  const instructions=paceLine(pace)+' Studio adds that hold. Supply timing.open as '+indices.length+
    ' integer durations for steps '+indices.join(', ')+' in this order. Omit step '+step+
    ' from open. Use 1 to 240 frames per hold, '+(1200-hold)+' in total at most.'+
    (named?' Supply timing.names as '+count+' short action labels, including step '+step+
      '. Use one or two words per label, without numbers or punctuation.':' Describe the key actions in poses.');
  function format(base,local){
    const properties={open:{type:'array',minItems:count-1,maxItems:count-1,items:{type:'integer',minimum:1,maximum:240}}};
    if(named)properties.names={type:'array',minItems:count,maxItems:count,items:{
      type:'string',minLength:1,maxLength:14,...(local?{pattern:'^[^"\\\\0-9:|\\r\\n,{}]{1,14}$'}:{})
    }};
    const timing={type:'object',additionalProperties:false,required:Object.keys(properties),properties};
    return {...base,properties:{...base.properties,timing}};
  }
  function read(raw){
    const t=raw.timing;
    if(!Array.isArray(t?.open)||t.open.length!==count-1||Object.keys(t).length!==(named?2:1)||
      t.open.some(v=>!Number.isInteger(v)||v<1||v>240)||
      named&&(!Array.isArray(t.names)||t.names.length!==count||
        t.names.some(v=>typeof v!=='string'||v.length>14||!/\p{L}/u.test(v)||/[\p{N}\p{C}|:]/u.test(v))))
      throw new Error('Check the Animator’s open holds.');
    const holds=[...t.open];
    holds.splice(step-1,0,hold);
    const timing=named?[fps+' fps',...holds.map((v,i)=>v+':'+t.names[i].trim())].join('|'):
      fps+' fps · Holds '+holds.join(',');
    if(timing.length>240||!honorsPace(readMiniature(timing),pace))throw new Error('Check the timing for this take.');
    return {...raw,timing};
  }
  return {format,read,instructions};
}
