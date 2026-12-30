import {vantagePoints} from './stage-site.mjs';
import {effectControl,effectLabel,effectLimit,addEffect} from './stage-effects.mjs';
import {dubControl,dubLabel,dubLimit,directLine} from './stage-dialogue.mjs';
import {sceneControl,designLabel,designLimit,directScene} from './stage-design.mjs';
import {readStage,stageTime,timeShot,maxDuration,views,heights,sizes,focusModes,lights,moves} from './stage.mjs';

// Compare one camera or a whole-scene design pass at the chosen shot.
// Keep these rules identical in the review player and in the save transaction.
export function limitFor(plan,index){
  return Math.min(240,maxDuration-stageTime(plan).frames+plan.shots[index].frames);
}
export function labelFor(key,value){
  if(key==='point')return vantagePoints[value];
  if(key==='bearing')return value+'°';
  if(effectControl(key))return effectLabel(key,value);
  if(dubControl(key))return dubLabel(key,value);
  if(sceneControl(key))return designLabel(key,value);
  const values={view:views,size:sizes,height:heights,light:lights,move:moves,focus:focusModes};
  if(Object.hasOwn(values,key))return values[key][value];
  return value+({yaw:'°',frames:'f',lens:' mm'}[key]??'');
}
export function limitReason({plan,cast},index,{control,value}){
  if(control==='point'||control==='bearing')return plan.site?'':'Choose an outdoor scene.';
  if(effectControl(control))return effectLimit(plan,index,{control,value});
  if(dubControl(control))return dubLimit(plan,{control,value});
  if(sceneControl(control))return designLimit({plan,cast},{control,value});
  if(plan.shots[index].track&&control!=='frames'&&control!=='light')return 'Choose Use Studio camera on this shot before changing its camera presets.';
  if(control==='view'&&value==='b'&&cast.length<2)return 'Requires a B performance.';
  if(control==='frames'&&value>limitFor(plan,index))return 'Longer than the remaining scene time.';
  if(control==='focus'&&plan.set==='key'&&value!=='deep')return 'Green screen uses deep focus.';
  return '';
}
export function proposal(record,index,chosen){
  const plan=structuredClone(record.plan),scene=new Map(),effects=new Map();
  for(const item of chosen){
    const why=limitReason(record,index,item);
    if(why)throw new Error(why);
    if(item.control==='point'||item.control==='bearing')plan.site[item.control]=item.value;
    else if(effectControl(item.control))effects.set(item.control,item.value);
    else if(dubControl(item.control))directLine(plan,item);
    else if(sceneControl(item.control))scene.set(item.control,item.value);
    else if(item.control==='frames')timeShot(plan.shots[index],item.value);
    else plan.shots[index][item.control]=item.value;
  }
  directScene(plan,scene);
  addEffect(plan,index,effects);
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
