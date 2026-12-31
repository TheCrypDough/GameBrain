import {limits} from '../look/light-meters.mjs';
import {gradePixels,transform} from '../look/grade.mjs';

// Studio grades display RGB. Keep the same controls and curve for the still,
// exported table and any preview rendered from it.
export function shotLook(light,warmth){
  if(!Number.isInteger(light)||Math.abs(light)>25||!Number.isInteger(warmth)||Math.abs(warmth)>20)
    throw new RangeError('Choose light from −25 to 25 and warmth from −20 to 20.');
  return {grade:{light,warmth,color:100,contrast:0,tint:0,bands:0},palette:['#000000','#ffffff']};
}

export function matchLight({a,b}){
  if(![a,b].every(n=>Number.isFinite(n)&&n>=12&&n<=240))return null;
  const desired=Math.round(50*Math.log2(a/b));
  const light=Math.min(25,Math.max(-25,desired));
  return {light,limited:desired!==light};
}

export function paintTrial(source,target,look,width){
  if(width){
    target.set(gradePixels(source,width,source.length/4/width,look));
    let clipped=0;
    for(let i=0;i<source.length;i+=4)if(limits(source,target,i))clipped++;
    return 4*clipped/source.length;
  }
  const paint=transform(look);
  let clipped=0;
  for(let i=0;i<source.length;i+=4){
    paint(source[i],source[i+1],source[i+2],target,i);
    target[i+3]=source[i+3];
    if(limits(source,target,i))clipped++;
  }
  return 4*clipped/source.length;
}

export function readTrial(data){
  let r=0,g=0,b=0;
  for(let i=0;i<data.length;i+=4){r+=data[i];g+=data[i+1];b+=data[i+2];}
  const n=data.length/4;
  return {colorB:[r,g,b].map(c=>Math.round(c/n)),b:(.2126*r+.7152*g+.0722*b)/n};
}
