import {cueTypes,cueLimit,cueFor} from './stage-cues.mjs';
import {stageTime} from './stage.mjs';

// Each decision is about one new, local sound. Other tracks stay untouched.
export const effectShapes={
  'sound-effects-designer':'fxSound',
  'editor':'fxPosition',
  'immersiveness-specialist':'fxSpace',
  'score-composer':'fxContour',
  'audio-mixer':'fxMix'
};
const sounds=Object.fromEntries(Object.entries(cueTypes).filter(([k])=>k!=='bed'&&k!=='clip').map(([k,[v]])=>[v,k]));
const levels=['35','45','55','65','75','85','95'];
const fades=['0','1','2','3','6','9','12'];
const distances=['-12','-6','-3','0','3','6','9','12','18','24','36','48'];
const durations=['3','5','7','9','12','16','24','36','48','72','96','144','192','240'];
function pick(key,label,values,job){
  return [key,label,Math.max(...values.map(v=>v.length)),job+' Choose one of '+values.join(', ')+'.',values];
}
// The staff can suggest what to compare. Only the stage knows which frame
// contains the moment after the creator has chosen a subset of the settings.
const points=['Picture cut','Cue starts','Cue ends','Shot midpoint'];
function listen(key){
  return pick(key,'Listen at',points,'Choose a moment to compare before and after adding the effect.');
}
export function effectPoints(plan,index,cue){
  const clock=stageTime(plan),{start,end}=clock.shots[index];
  return {'Picture cut':start,'Shot midpoint':Math.floor((start+end-1)/2),
    ...(cue&&{'Cue starts':cue.at,'Cue ends':Math.min(clock.frames,cue.at+cue.length)-1})};
}

function advice(check,pass){
  return [pick('check','Try this',check,'Choose an audible test for the creator.'),
    pick('handoff','Handoff',pass,'Choose one next listening decision.')];
}
export const effectAdvice={
  fxSound:advice(['Close your eyes and identify the action.','Mute the cue and compare the reaction.'],
    ['Check the effect against the nearest cut.','Try one quieter alternative.']),
  fxPosition:advice(['Compare the onset against the visible movement.','Check whether the sound gives the action away.'],
    ['Keep a pause before the reveal.','Test the same sound directly on the cut.']),
  fxSpace:advice(['Listen for a sudden change of room tone.','Check the sense of distance with the picture hidden.'],
    ['Try a shorter tail.','Carry the sound through the cut.']),
  fxContour:advice(['Listen for a click at the end of the effect.','Check the gap before the next beat.'],
    ['Leave a moment of silence.','Soften the attack if it hides the action.']),
  fxMix:advice(['Check quiet speech at low playback volume.','Compare the effect on a small speaker.'],
    ['Compare with and without ducking.','Check the balance after the last edit.'])
};
export const effectForms={
  fxSound:[
    pick('noise','Sound',Object.keys(sounds),'Choose a local effect for the action or place.'),
    ['reason','Story purpose',145,'What would this sound tell someone who cannot see the action?']
  ],
  fxPosition:[
    pick('spot','Start offset',distances,'Frames after the first frame of this shot. A negative number gives a prelap. Stay inside the scene.'),
    listen('sync')
  ],
  fxSpace:[
    pick('stay','Duration',durations,'Pick frames at 24 fps. A cue can cross the cut.'),
    ['space','Sense of place',145,'How can the audience tell how near or far the source is?']
  ],
  fxContour:[
    pick('rise','Fade in',fades,'Choose a fade in frames. A hard attack can use zero.'),
    pick('tail','Fade out',fades,'Choose a release in frames. Leave space before the next beat.'),
    ['gap','Leave room',145,'Where should a score leave silence around this action?']
  ],
  fxMix:[
    pick('gain','Volume',levels,'Set the cue volume as a percent.'),
    pick('dip','Lower under dialogue',['Yes','No'],'Should this sound drop when the actors speak?'),
    listen('listen')
  ]
};
const controls={noise:'kind',spot:'at',stay:'length',rise:'fadeIn',tail:'fadeOut',gain:'volume',dip:'duck'};
export function effectControl(key){return Object.hasOwn(controls,key);}
export function effectSetting(shape,field,text){
  if(!effectControl(field)||!effectForms[shape].find(row=>row[0]===field)?.[4]?.includes(text))return null;
  return {control:field,value:field==='noise'?sounds[text]:field==='dip'?text==='Yes':Number(text)};
}
export function effectLabel(key,value){
  if(value===undefined)return 'New cue';
  if(key==='noise')return cueTypes[value][0];
  if(key==='dip')return value?'Yes':'No';
  if(key==='spot'&&!value)return 'On cut';
  return (key==='spot'&&value>0?'+':'')+value+(key==='gain'?'%':'f');
}

export function effectLimit(plan,index,item){
  if(plan.cues?.length>=cueLimit)return 'All eight cue slots are in use. Make space in Sound first.';
  if(item.control==='spot'){
    const clock=stageTime(plan);
    const at=clock.shots[index].start+item.value;
    if(at<0||at>=clock.frames)return 'Starts outside this scene. Leave this choice off to start on the cut.';
  }
  return '';
}

// Without a chosen sound the timing and level suggestions remain a draft.
// The creator can listen to a sound on its own before adding other choices.
export function addEffect(plan,index,selected){
  if(!selected.has('noise'))return;
  const clock=stageTime(plan);
  const at=clock.shots[index].start+(selected.get('spot')??0);
  const cue=cueFor(selected.get('noise'),at,clock.frames);
  for(const [key,value] of selected)if(key!=='spot')cue[controls[key]]=value;
  (plan.cues??=[]).push(cue);
}
export function effectSettings(plan,index,original){
  if((plan.cues?.length??0)!==(original.cues?.length??0)+1)return {};
  const cue=plan.cues.at(-1),start=stageTime(original).shots[index].start;
  return Object.fromEntries(Object.entries(controls).map(([key,field])=>[key,key==='spot'?cue.at-start:cue[field]]));
}

export function effectBrief({plan,frames,shots},index,note){
  const {start,end}=shots[index];
  const voices=Object.entries(plan.sound??{}).map(([side,v])=>side.toUpperCase()+' f'+(v.at+1));
  const layers=plan.cues??[];
  const placements=layers.filter(c=>!c.muted).map(c=>c.at+1);
  return [
    `24 fps. Scene 1–${frames}. Shot ${index+1} f${start+1}–${end}, ${plan.shots[index].track?'Blender':plan.shots[index].view}.`,
    `Offset 0 at f${start+1}. Range -${start} to +${frames-start-1}f.`,
    voices.length?'Line starts '+voices.join(', ')+'.':'No dialogue.',
    placements.length?'Existing cue starts '+placements.join(', ')+'.':'No active cues.',
    note
  ].filter(Boolean).join(' ');
}
