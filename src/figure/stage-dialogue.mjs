import {stageTime} from './stage.mjs';

// The sound department receives timings and peak levels. No samples,
// titles, transcripts, storage keys or actor names are in its brief.
export const dubShapes={
  'dialogue-performance-director':'dubCue',
  'voice-specialist':'dubLevel',
  'lip-sync-timing-specialist':'dubLead',
  'lip-sync-implementation-specialist':'dubAmount',
  'audio-mixer':'dubBalance'
};
const controls={
  onset:['at','Line shift',[-12,-8,-6,-4,-2,-1,0,1,2,4,6,8,12],
    'Shift the voice by this many frames. Positive plays later.'],
  level:['volume','Level (%)',[35,50,65,75,80,85,90,95,100,110,120,135],
    'Set playback volume. Keep headroom for the other person.'],
  lead:['advance','Mouth lead',[-6,-4,-3,-2,-1,0,1,2,3,4,6],
    'Set how many frames the lips lead speech. Negative lags.'],
  motion:['amount','Lip motion (%)',[30,45,55,65,75,85,95,100,115,130,145],
    'Set the strength of automatic mouth motion. Manual shapes stay exact.']
};
const focus={even:'Equal',a:'Favor A',b:'Favor B'};
const sides=['a','b'];
const mapping=new Map([['duet',{field:'balance'}]]);
function pair(key){
  const [field,label,numbers,instruction]=controls[key];
  const values=numbers.map(String);
  return sides.map(slot=>{
    const name=slot.toUpperCase(),control=key+name;
    mapping.set(control,{slot,field});
    return [control,name+' · '+label,3,instruction+' Choose one of '+values.join(', ')+'.',values];
  });
}
function choice(key,label,options){
  return [key,label,Math.max(...options.map(v=>v.length)),label+'. Choose one of '+options.join(' | '),options];
}
function listen(key){
  return choice(key,'Listen at',['A enters','A peak','A ends','B enters','B peak','B ends','Overlap']);
}
// A specialist never has the actual audio. Proposed checks are options the
// editor can verify. Only the player's local signal can locate a sound.
function checks(tests,handoffs){
  return [choice('check','Try this',tests),choice('handoff','Handoff',handoffs)];
}
const advice={
  dubCue:checks([
    'Compare the pause before the reply with the camera change.',
    'Watch the listener while the other voice enters.',
    'Check the end of the line for a clipped breath.'
  ],['Protect the reaction before tightening the gap.','Compare a quicker response.','Keep a beat before the cut.']),
  dubLevel:checks([
    'Try the same line more quietly and closer to the microphone.',
    'Hold the pause but release the last sound more softly.',
    'Try a firmer onset without raising the level.'
  ],['Keep the strongest syllable clear.','Match the apparent distance.','Check the quietest word.']),
  dubLead:checks([
    'Scrub one frame at a time from closed lips to the first sound.',
    'Pause just after speech and check when the mouth settles.',
    'Compare leading the sound against waiting for it.'
  ],['Keep the onset and adjust the release.','Check the lips during a silent hold.','Compare a shorter lead.']),
  dubAmount:checks([
    'Try one closed key on a pause and replay the surrounding second.',
    'Compare round and open shapes on the strongest beat.',
    'Check the automatic motion with a quiet beat and a loud one.'
  ],['Keep corrections tied to the recorded frames.','Protect the resting shape.','Check the silhouette in the wide shot.']),
  dubBalance:checks([
    'Check the quieter voice at low volume.',
    'Listen for a sudden dip after the speaker stops.',
    'Compare the same entrance with equal levels.'
  ],['Check intelligibility on a small speaker.','Keep the reply clear under any effects.','Listen for clipped endings in the cut.'])
};
export const dubForms={
  dubCue:[...pair('onset'),listen('listen')],
  dubLevel:[...pair('level'),listen('booth')],
  dubLead:[...pair('lead'),listen('closure')],
  dubAmount:[...pair('motion'),listen('correction')],
  dubBalance:[
    ['duet','Overlap focus',7,'Choose Equal, Favor A or Favor B. Favoring a speaker lowers the other voice during speech.',Object.values(focus)],
    listen('headroom'),
    choice('access','Accessibility',['Check speaker labels.','Check caption entrances.','Check the cut without sound.'])
  ]
};
export function voiceAdvice(shape){
  return advice[shape];
}
export function dubSetting(shape,key,text){
  if(!mapping.has(key)||!dubForms[shape]?.find(f=>f[0]===key)?.[4]?.includes(text))return null;
  const value=key==='duet'?Object.keys(focus).find(k=>focus[k]===text):Number(text);
  return {control:key,value};
}
export const dubControl=key=>mapping.has(key);
export function dubLabel(key,value){
  if(value==null)return 'No line';
  if(key==='duet')return focus[value];
  const field=mapping.get(key).field;
  if(field==='at')return value===0?'Keep timing':Math.abs(value)+'f '+(value<0?'earlier':'later');
  if(field==='advance')return value+'f';
  return value+'%';
}
export function dubLimit(plan,{control,value}){
  const {field,slot}=mapping.get(control);
  const sound=plan.sound;
  if(field==='balance')return sound?.a&&sound.b?'':'Use two voice tracks to change the focus.';
  const v=sound?.[slot];
  if(!v)return 'Add a line for '+slot.toUpperCase()+' first.';
  if((field==='advance'||field==='amount')&&plan[slot].avatar)return 'The imported actor controls its own face.';
  if(field==='at'&&(v.at+value<0||v.at+value>=stageTime(plan).frames))return 'This timing starts outside the scene.';
  return '';
}
export function dubSettings(plan,original=plan){
  const state={duet:plan.balance??'even'};
  for(const [control,{slot,field}] of mapping){
    const v=plan.sound?.[slot];
    if(v)state[control]=field==='at'?v.at-original.sound[slot].at:v[field];
  }
  return state;
}
export function directLine(plan,{control,value}){
  const {field,slot}=mapping.get(control);
  if(field==='balance'){
    if(value==='even')delete plan.balance;
    else plan.balance=value;
  }else if(field==='at')plan.sound[slot].at+=value;
  else plan.sound[slot][field]=value;
}
export function dubBrief({plan,frames,shots},index,note,stats={}){
  const lines=sides.flatMap(slot=>{
    const v=plan.sound?.[slot],reading=stats[slot];
    if(!v)return [];
    const mix=reading?' '+reading.duration+'f peak '+reading.peak+'%':'';
    return [slot.toUpperCase()+' f'+(v.at+1)+mix+' gain '+v.volume+'% '+
      (plan[slot].avatar?'GLB face fixed':'lip lead '+v.advance+'f motion '+v.amount+'%')+'.'];
  });
  return [`24fps, ${frames}f. Shot ${index+1} f${shots[index].start+1}. Levels only. No audio sent.`,
    ...lines,'Focus '+focus[plan.balance??'even']+'. Ignore missing roles.',
    Object.keys(plan.sound??{}).some(k=>k.length>1)?'Direct A and B only. Other lines keep their settings.':'',note].filter(Boolean).join(' ');
}
