import {stageTime,timeShot,views} from './stage.mjs';
import {finishKey,shotStyle} from './stage-style.mjs';
import {lengthOf} from './stage-voice.mjs';

// A roll trades frames between the neighbors. Always resample the source
// cameras and focus pulls once, even after many nudges back and forth.
export function rollLimits(plan,index){
  const a=plan.shots[index],b=plan.shots[index+1];
  if(!a||!b||!Number.isInteger(index))throw Error('Choose a cut between two shots.');
  return {min:Math.max(3-a.frames,b.frames-240),max:Math.min(240-a.frames,b.frames-3)};
}

export function rollCut(plan,index,delta){
  const {min,max}=rollLimits(plan,index);
  if(!Number.isSafeInteger(delta)||delta<min||delta>max)throw Error('Keep each shot between 3 and 240 frames.');
  const next=structuredClone(plan);
  if(delta){
    const a=next.shots[index],b=next.shots[index+1];
    timeShot(a,a.frames+delta);
    timeShot(b,b.frames-delta);
  }
  return next;
}

export function edges(plan,index,sources){
  const clock=stageTime(plan);
  return [index,index+1].map(i=>{
    const shot=plan.shots[i],span=clock.shots[i];
    const frame=i===index?span.end-1:span.start;
    const lines=[];
    for(const [slot,line] of Object.entries(plan.sound??{})){
      const source=sources.get(line.version);
      if(source&&frame>=line.at&&frame<line.at+lengthOf(line,source))lines.push(slot);
    }
    return {frame,number:i+1,frames:shot.frames,lines,camera:shot.track?'Blender camera':views[shot.view],
      finish:finishKey(shotStyle(plan,shot))};
  });
}

export function foregroundNote(points){
  const hits=points.filter(p=>p.coveredBy);
  if(!hits.length)return '';
  const name=p=>p.label==='P'?'Prop center':p.label+'’s face mark';
  return hits.map(p=>name(p)+' under shape '+p.coveredBy).join(', ')+'.';
}

export function cutNotes(pair){
  const [a,b]=pair;
  const notes=[];
  for(const row of pair){
    const hit=foregroundNote(row.points);
    if(hit)notes.push('Frame '+(row.frame+1)+' · '+hit);
  }
  const order=row=>{
    const left=row.points.find(p=>p.label==='A'),right=row.points.find(p=>p.label==='B');
    return left&&right&&Math.abs(left.x-right.x)>.035?Math.sign(left.x-right.x):0;
  };
  if(order(a)*order(b)<0)notes.push('A and B switch sides. Check the eye lines before keeping the reversal.');
  const prop=row=>row.points.some(p=>p.label==='P');
  if(prop(a)!==prop(b))notes.push('The prop mark '+(prop(a)?'leaves':'enters')+' the frame. Follow the action across the cut.');
  const bridge=[...new Set(a.lines.filter(slot=>b.lines.includes(slot)).map(slot=>slot[0].toUpperCase()))];
  if(bridge.length)notes.push(bridge.length===2?'Both voice clips continue across the cut. Listen for the reaction.':
    bridge[0]+'’s voice clip continues across the cut. Check when the reaction lands.');
  if(a.finish!==b.finish)notes.push('The color treatment changes here. Check skin and costume colors.');
  if(!notes.length)notes.push('Follow a hand, gaze or prop from one frame to the next. Does the action carry through?');
  return notes;
}
