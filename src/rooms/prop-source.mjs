import { createHash } from 'node:crypto';
import { exportPlan } from './transfer.mjs';

// Correlate one exported part with its saved source. The tag only checks
// the version. It carries no permissions or proof of provenance. The creator must review
// the proposal and only a signed-in project session can submit it.
const stamp=(source,name)=>createHash('sha256')
  .update(['gamebrain.prop.v1',source.id,source.sha256,name].join('/')).digest('hex');

export function stampProps(source){
  return Object.fromEntries(exportPlan(source.plan).props.map(v=>[v.id,stamp(source,v.id)]));
}

export function fromBlender(source,input){
  const {fromBlender:v}=input;
  const fail=()=>new Error('Choose a single prop position from the current version of the linked set.');
  if(!v||typeof v!=='object'||Object.keys(v).sort().join()!=='east,name,north,stamp,turn'||
    ['target','width','placement','move'].some(k=>Object.hasOwn(input,k))||
    typeof v.name!=='string'||![v.east,v.north,v.turn].every(Number.isFinite)||
    Math.abs(v.turn)>180||Math.abs(v.east)>500||Math.abs(v.north)>500)throw fail();
  const i=exportPlan(source.plan).props.findIndex(p=>p.id===v.name);
  if(i<0||v.stamp!==stamp(source,v.name))throw fail();
  return position(source.plan.props[i],v,input);
}

// Directing a move in a held shot uses offsets from the saved furnishing.
// A GLB instead supplies an absolute point plus the turn after export.
export function fromShot(source,input){
  const {target,move,focus}=input;
  const item=source.plan.props.find(v=>v.id===target);
  if(!item||!Number.isInteger(focus)||!move||typeof move!=='object'||
    Object.keys(move).sort().join()!=='east,north,turn'||
    ['width','placement','fromBlender','camera'].some(k=>Object.hasOwn(input,k))||
    ![move.east,move.north,move.turn].every(Number.isFinite)||
    Math.abs(move.turn)>180||Math.abs(move.east)>500||Math.abs(move.north)>500)
    throw new Error('Choose a furnishing in one film frame and check the move.');
  return position(item,{east:item.at[0]+move.east,north:item.at[1]+move.north,turn:move.turn},input);
}

function position(item,v,{time,quality,focus,coast}){
  const at=[v.east,v.north].map((n,j)=>Math.abs(n-item.at[j])<.00008?item.at[j]:Number(n.toFixed(4)));
  let angle=item.angle;
  if(Math.abs(v.turn)>=.0001){
    angle=Number((angle+v.turn).toFixed(4));
    if(Math.abs(angle)>360)angle=Number((angle%360).toFixed(4));
  }
  return {target:item.id,placement:{at,angle},time,quality,focus,coast};
}
