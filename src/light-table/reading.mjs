import {paceLine} from './held-pace.mjs';
import {at,timeline} from './sequence.mjs';
import {fitPictures} from './spacing.mjs';

// Shared by the Light table, its local preview and the Studio writer.
// Only describe the exact holds and optionally a coarse creator-selected
// comparison. Never place take IDs, images, notes or titles in the request.
export const movementLimit=420;
export function baseline(fps,holds,purpose='alternative',pace){
  const total=holds.reduce((a,b)=>a+b,0);
  const actions=holds.length;
  if(purpose!=='alternative'&&purpose!=='review')throw new Error('Choose how to review the motion.');
  const aim=purpose==='alternative'?
    (pace?'Try a distinct rhythm on open holds.':'Change the holds to propose a distinct rhythm. Keep the same step count.'):'Review this rhythm.';
  const summary=`Current timing · ${actions} steps at ${fps} fps, ${total} frames. Holds · ${holds.join(actions>16?',':', ')}. ${aim}`;
  return pace?summary+'\n'+paceLine(pace):summary;
}
export function observation(code,count){
  if(code==='')return '';
  if(typeof code!=='string'||!/^([2-9]|[1-3][0-9]|4[0-8])\/(0|[1-9][0-9]{0,2}|1000)$/u.test(code))
    throw new Error('Check the optional motion reading.');
  const [step,change]=code.split('/').map(Number);
  if(step>count)throw new Error('Choose a change in this take.');
  return change?`Local comparison · largest pixel change from step ${step-1} to ${step} (~${change/10}%).`:
    'Local comparison · less than 0.05% changed at any step.';
}
export function movementBrief(ask,timing,reading){
  return [ask.trim(),timing,reading].filter(Boolean).join('\n');
}

// Compare adjacent thumbnails on a transparent ground. Premultiplication
// ignores color in fully transparent pixels. This does not identify objects,
// measure physical movement or infer the meaning of a cut.
export function pixelChange(a,b){
  const n=a.length;
  if(!n||n%4||n!==b.length)throw new Error('Use thumbnails of the same size.');
  let changes=0;
  for(let i=0;i<n;i+=4){
    const left=a[i+3],right=b[i+3];
    if(Math.abs(left-right)>=24||
      Math.abs(a[i]*left-b[i]*right)>=24*255||
      Math.abs(a[i+1]*left-b[i+1]*right)>=24*255||
      Math.abs(a[i+2]*left-b[i+2]*right)>=24*255)changes++;
  }
  return Math.round(4000*changes/n);
}

export function motionRead(count,getPixels){
  let last=getPixels(0),peak=0,step=2;
  const values=[];
  for(let i=1;i<count;i++){
    const next=getPixels(i),change=pixelChange(last,next);
    if(change>peak){step=i+1;peak=change;}
    last=next;values.push(change);
  }
  return {values,code:step+'/'+peak,step};
}

export function comparePlans({plan,pictures},offer){
  const a=timeline(plan,pictures.length);
  const fit=fitPictures(offer,plan.rows.length);
  if(!fit)return null;
  const rows=plan.rows.map((row,i)=>({...row,hold:fit[i].hold}));
  const b=timeline({...plan,fps:offer.fps,rows},pictures.length);
  return {a,b,fit,length:Math.max(a.frames/a.fps,b.frames/b.fps)};
}
export function position(time,seconds){
  const frame=Math.min(time.frames-1,Math.floor(Math.max(0,seconds)*time.fps+1e-9));
  return {row:at(time,frame),frame,finished:seconds>=time.frames/time.fps};
}
