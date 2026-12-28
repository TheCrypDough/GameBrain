import {readStage,stageTime,maxDuration,views,heights,sizes,focusModes,lights,moves} from './stage.mjs';

// Compare named camera choices. The only scene-wide control is light.
// Keep these rules identical in the review player and in the save transaction.
export function limitFor(plan,index){
  return Math.min(240,maxDuration-stageTime(plan).frames+plan.shots[index].frames);
}
export function labelFor(key,value){
  const values={view:views,size:sizes,height:heights,light:lights,move:moves,focus:focusModes};
  if(Object.hasOwn(values,key))return values[key][value];
  return value+({yaw:'°',frames:'f',lens:' mm'}[key]??'');
}
export function limitReason({plan,cast},index,{control,value}){
  if(control==='view'&&value==='b'&&cast.length<2)return 'Requires a B performance.';
  if(control==='frames'&&value>limitFor(plan,index))return 'Longer than the remaining scene time.';
  if(control==='focus'&&plan.set==='key'&&value!=='deep')return 'Green screen uses deep focus.';
  return '';
}
export function proposal(record,index,chosen){
  const plan=structuredClone(record.plan);
  for(const item of chosen){
    const why=limitReason(record,index,item);
    if(why)throw new Error(why);
    if(item.control==='light')plan.light=item.value;
    else plan.shots[index][item.control]=item.value;
  }
  return readStage(plan,record.cast.length===2);
}

// Film stage displays frames from 1. The exclusive end on the 0-based
// clock is the number of the last visible frame. A change to the last
// shot has no following camera to compare.
export function timingChange(plan,index,duration){
  const {shots}=stageTime(plan);
  const before=shots[index].end,after=shots[index].start+duration;
  if(before===after)return null;
  const difference=Math.abs(after-before),direction=after<before?'earlier':'later';
  const last=index===shots.length-1;
  const text=`${last?'Scene':'Shot'} ends at frame ${after} instead of ${before} · ${difference} frame${difference===1?'':'s'} ${direction}.`;
  return {text,jump:last?null:Math.min(before,after)};
}
