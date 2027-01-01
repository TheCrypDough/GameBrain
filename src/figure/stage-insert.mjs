import {shot,maxShots} from './stage.mjs';
import {cutOptics} from './stage-optics.mjs';

// A cutaway borrows time. Split camera and focus curves at the original
// offsets. Keep the stage clock, acting, dialogue, sound and grading.
export function divideShot(s,split,reverse=false){
  const tail={...s,frames:s.frames-split};
  cutOptics(s,tail,split,reverse);
  if(reverse){
    delete tail.target;
    Object.assign(tail,{view:'b',size:'close',lens:65,focus:'shallow',yaw:0,move:'fixed'});
  }
  for(const key of ['track','pull'])if(s[key]){
    if(reverse)delete tail[key];
    else tail[key]=s[key].slice(split);
    s[key]=s[key].slice(0,split);
  }
  s.frames=split;
  return tail;
}

export function insertView(original,target,{size='full',height='high',yaw=0}={}){
  return {...shot('detail',original.frames),target,size,height,lens:32,yaw,focus:'soft',
    ...(Object.hasOwn(original,'look')&&{look:original.look})};
}

export function cutToObject(shots,index,view,local,length){
  const original=shots[index];
  const after=original.frames-local-length;
  if(!Number.isInteger(length)||length<3||!Number.isInteger(local)||local<0||after<0||
    (local&&local<3)||(after&&after<3))return {warning:'Leave at least three frames in each part of the shot.'};
  const pieces=Number(local>0)+Number(after>0);
  if(shots.length+pieces>maxShots)return {warning:'This would exceed 12 shots. Reframe the whole shot or remove another cut.'};
  const left={...original};
  const middle=local?divideShot(left,local):left;
  const result=local?[left]:[];
  result.push({...view,frames:length});
  if(after)result.push(divideShot(middle,length));
  // Opening and reaction defaults count the original shot once. A
  // shared local number only groups contiguous fragments of that shot.
  const section=original.section??(pieces?Array.from({length:maxShots},(_,i)=>i+1)
    .find(key=>!shots.some(s=>s.section===key)):undefined);
  if(section)for(const s of result)s.section=section;
  return {shots:shots.toSpliced(index,1,...result)};
}
