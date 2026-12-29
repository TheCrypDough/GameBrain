import {duration,landKind,readLand} from '../landscape/plan.mjs';
import {readSurface} from '../landscape/surfaces.mjs';

export const vantagePoints={start:'Starting point',shore:'First stop',high:'Lookout',far:'Far side'};

// Retain one exact environment. Omit the landscape's separate shot list,
// title, workflow, private palette notes and other project attachments.
export function siteFor({id,data}){
  return {id,land:readLand(data),surface:readSurface(data),clock:data.frame.clock,point:'start',bearing:0};
}

export function readSite(input){
  if(!input||typeof input.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(input.id)||
    !Number.isFinite(input.clock)||input.clock<0||input.clock>duration||
    !Number.isInteger(input.bearing)||input.bearing<0||input.bearing>359||
    typeof input.point!=='string'||!Object.hasOwn(vantagePoints,input.point)||
    !Object.hasOwn(input,'surface')||Object.keys(input).length!==6)
    throw new Error('Choose a saved landscape, a route stop and a direction.');
  const {id,clock,point,bearing}=input;
  return {id,land:readLand({kind:landKind,land:input.land}),surface:readSurface(input),clock,point,bearing};
}

export function publicSite({land,surface,clock,point,bearing}){
  return {land,surface,clock,point,bearing};
}
