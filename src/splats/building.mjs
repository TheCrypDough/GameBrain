import {StudioError} from '../studio-fields.mjs';
import {roomFromScan,floorRuns} from './room.mjs';
import {levelOf,levelLabel,landings} from './storeys.mjs';
import {registered,specification,connect} from '../rooms/flights.mjs';
import {exportPlan} from '../rooms/transfer.mjs';

const uid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u;
const changed=()=>new StudioError('Reopen the approved scan to check the original elevations and wall plans.',409);

// A lift or a returning camera is evidence for a landing, never a staircase.
// Use one continuous camera visit per level. Keep all wall lines at the given
// elevation. Other visits contribute to the footprint without splicing shots.
export function surveyFloors(plan,version){
  const heights=[...new Set(plan.stops.map(levelOf))].sort((a,b)=>a-b);
  if(heights.length<2||heights.length>5)throw Error('Use a scan visiting two to five levels.');
  const runs=floorRuns(plan);
  return heights.map((m,i)=>{
    const label=levelLabel(m),visits=runs.filter(r=>r.m===m);
    if(!visits.length)throw Error('Add a player wall at '+label+' before connecting all the levels.');
    const rise=i===heights.length-1?null:Math.round((heights[i+1]-m)*100)/100;
    if(rise!==null&&(rise<2.4||rise>6))throw Error('To connect '+label+' and '+levelLabel(heights[i+1])+', use floors spaced 2.4 to 6 m apart.');
    const run=visits[0],height=Math.min(2.4,rise===null?2.4:Math.round((rise-.22)*100)/100);
    const footprint=plan.stops.filter(s=>levelOf(s)===m);
    const {plan:drawing,doors}=roomFromScan(plan,run.start,{height,footprint});
    const marks=landings(plan.stops).filter(({a,b})=>levelOf(a)===m||levelOf(b)===m)
      .map(({a})=>[a.east,a.north]);
    const name='Scan v'+version+' · '+label;
    drawing.name=name;
    drawing.source=name+'. Player walls and first visit only. Estimated outline, '+height+' m walls and doorways. Confirm scale, clearances and any new stairs. No lift or photo model.';
    return {id:String(i+1).padStart(36,'0'),name,label,m,rise,marks,doors,visits:visits.length,plan:drawing};
  });
}

function survey(captures,p,id,review){
  if(!uid.test(id)||!uid.test(review))throw changed();
  const take=captures.open(p,id);
  const note=captures.notes(p,id)[0];
  if(note?.id!==review||note.decision!=='approve')throw changed();
  captures.source(p,take.key,take.stamp);
  try{
    const floors=surveyFloors(take.plan,take.version);
    return {floors,origin:{id,review,version:take.version,heights:floors.map(f=>f.m)}};
  }catch(error){throw new StudioError(error.message);}
}

export function surveyPreview(captures,p,id,review){
  const {floors,origin}=survey(captures,p,id,review);
  const stairs=[];
  for(let i=0;i<floors.length-1;i++){
    const a=floors[i],b=floors[i+1];
    stairs.push(registered(a.plan,b.plan,a.rise,stairs.at(-1),null,null,a.marks));
  }
  const draft={name:'Location from scan v'+origin.version,levels:floors.map(f=>f.id),stairs};
  return {origin,draft,floors:floors.map(row=>({...row,plan:exportPlan(row.plan)}))};
}

export function checkSurvey(captures,p,{scan,review,record,consent,parent}){
  if(consent!=='yes'||parent!=='')throw new StudioError('Review the estimated architecture and confirm the private copies.');
  const {origin,floors}=survey(captures,p,scan,review);
  let spec;
  try{spec=specification(JSON.parse(record));}
  catch{throw new StudioError('Check the stair positions, spacing and location name.');}
  if(floors.length!==spec.levels.length||floors.some((f,i)=>f.id!==spec.levels[i])||
     spec.stairs.some((s,i)=>s.rise!==floors[i].rise||s.from.some((n,j)=>n!==s.to[j])))throw changed();
  try{connect(spec,new Map(floors.map(f=>[f.id,exportPlan(f.plan)])));}
  catch(error){throw new StudioError(error.message);}
  return {spec,floors,origin};
}
