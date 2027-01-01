import {ground} from './grade.mjs';

// Elevations are metres relative to the scan's base floor. A lift is the
// vertical leg between two stops. Its landing is never inferred from a
// different camera height or two rooms that overlap on the map.
export const levelOf=p=>p?.level??0;
export const levelLabel=m=>m===0?'Ground':(m>0?'+':'')+m+' m';
export const changing=(a,b)=>!!a&&!!b&&levelOf(a)!==levelOf(b);
export const levelField=m=>m?{level:m}:{};
export const floorHeight=(climbs,p)=>levelOf(p)||ground(climbs,p.east,p.north);

export function readLevel(m){
  if(!Number.isFinite(m)||Math.abs(m)>500||Math.abs(m*100-Math.round(m*100))>1e-8||
     m!==0&&Math.abs(m)<2)
    throw Error('Choose a floor elevation within 500 m of ground, in centimetres or whole metres. Allow at least 2 m between floors.');
  return Math.round(m*100)/100;
}
export const onLevel=(lines,m)=>(lines??[]).filter(line=>(line[4]??0)===m);
export function landings(stops){
  const trips=[];
  for(let i=1;i<stops.length;i++){
    const a=stops[i-1],b=stops[i];
    if(changing(a,b))trips.push({start:i-1,a,b});
  }
  return trips;
}
export function checkStoreys(stops,climbs,walls){
  const floors=[...new Set([0,...stops.map(levelOf),...walls.map(w=>w[4]??0)])].sort((a,b)=>a-b);
  if(floors.some((h,i)=>i>0&&h-floors[i-1]<2-1e-8))
    throw Error('Leave at least 2 m between floor elevations.');
  for(const {a,b} of landings(stops)){
    if(Math.max(Math.abs(a.east),Math.abs(a.north))>500||Math.hypot(a.east-b.east,a.north-b.north)>.001)
      throw Error('A lift needs two stops at the same point within the walking area. Move the landing or undo this edit.');
    if((!levelOf(a)||!levelOf(b))&&ground(climbs,a.east,a.north)>.001)
      throw Error('Place the ground landing away from stairs and slopes.');
  }
}

// Preserve the onward route and use this stop for departure. A later lift
// keeps its own destination. Undo restores the old timing in one edit.
export function insertLift(plan,index,elevation){
  if(plan.track)throw Error('Use stops only before changing floors.');
  const level=readLevel(elevation);
  const stops=structuredClone(plan.stops),entry=stops[index];
  if(levelOf(entry)===level)throw Error('Choose a different destination floor.');
  if(stops.length>=8)throw Error('A lift needs one spare stop. Remove a stop first.');
  if(changing(entry,stops[index+1]))throw Error('Select the arrival stop or the next stop on this floor.');
  const exit={...entry,...levelField(level)};
  if(!level)delete exit.level;
  for(let i=index+1;i<stops.length&&!changing(entry,stops[i]);i++){
    if(level)stops[i].level=level;else delete stops[i].level;
  }
  entry.seconds=2;
  stops.splice(index+1,0,exit);
  return {...plan,stops};
}
export function removeLift(plan,index){
  const stops=structuredClone(plan.stops),a=stops[index],b=stops[index+1];
  if(!changing(a,b)||stops.length<3)throw Error('Keep at least two camera stops.');
  const m=levelOf(a);
  a.seconds=b.seconds;a.surface=b.surface;
  for(let i=index+2;i<stops.length&&!changing(b,stops[i]);i++){
    if(m)stops[i].level=m;else delete stops[i].level;
  }
  stops.splice(index+1,1);
  if(!stops.some(s=>!changing(s,b))&&onLevel(plan.walls,levelOf(b)).length)
    throw Error('Clear the destination walls first or keep this connection.');
  return {...plan,stops};
}
export function moveShaft(stops,i){
  for(const dir of [-1,1]){
    for(let j=i;changing(stops[j],stops[j+dir]);j+=dir){
      stops[j+dir].east=stops[i].east;
      stops[j+dir].north=stops[i].north;
    }
  }
}

export function levelDuring(climbs,a,b,t,east,north){
  if(!changing(a,b))return levelOf(a)||ground(climbs,east,north);
  return levelOf(a)+(levelOf(b)-levelOf(a))*t*t*(3-2*t);
}
