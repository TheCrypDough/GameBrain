import {channels,capacity,curves,keysAt,poseAt} from './poses.mjs';
import {timing,moves} from './recipe.mjs';

export function poseTarget(data,frame){
  const {frames}=timing(data);
  if(!Number.isInteger(frame)||frame<0||frame>=frames)throw new Error('Choose a frame in the saved action.');
  return {motion:data.motion,tempo:data.tempo,frame,frames};
}
const rows=(data,t)=>keysAt(data.poses?.[t.motion],t.frames);
export function focusLabel(t){
  return moves[t.motion][0]+' · frame '+(t.frame+1)+' of '+t.frames+' · '+t.tempo+'% speed';
}
export function poseBaseline(data,t){
  const keys=rows(data,t);
  const values=poseAt(keys,t.frames,t.frame);
  const shape=keys.find(r=>r[0]===t.frame);
  const selected=channels.flatMap(([key],i)=>{
    const v=Math.round(values[i]);
    return v?[key+' '+v]:[];
  });
  return focusLabel(t)+' · 24 fps · '+(shape?curves[shape[1]]:'no key')+'. '+
    'Current offsets (degrees, eyes and expression in %) · '+(selected.join(', ')||'none')+'.';
}

export function canDirect(data,t){
  const keys=rows(data,t);
  return data.motion===t.motion&&data.tempo===t.tempo&&(keys.length<capacity||keys.some(row=>row[0]===t.frame));
}

function slot(control){
  if(control==='pose.ease')return 1;
  const i=channels.findIndex(([k])=>'pose.'+k===control);
  if(i<0)throw new Error('Choose a pose control.');
  return i+2;
}

export function appliedSettings(data,t){
  if(data.motion!==t.motion||data.tempo!==t.tempo)return {};
  const row=rows(data,t).find(r=>r[0]===t.frame);
  if(!row)return {};
  const values={'pose.ease':row[1]};
  channels.forEach(([key],i)=>values['pose.'+key]=row[i+2]);
  return values;
}

export function applyPose(data,t,option){
  if(!canDirect(data,t))throw new Error('Restore the action and make room for this key.');
  const keys=rows(data,t);
  let row=keys.find(r=>r[0]===t.frame);
  if(!row){
    row=[t.frame,'smooth',...poseAt(keys,t.frames,t.frame).map(Math.round)];
    keys.push(row);keys.sort((a,b)=>a[0]-b[0]);
  }
  row[slot(option.control)]=option.value;
  data.poses??={};
  data.poses[t.motion]={frames:t.frames,keys};
}

export function poseBrief(baseline,question){
  return question.trim()+'\n'+baseline;
}
