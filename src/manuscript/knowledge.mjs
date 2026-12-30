// A reveal becomes available after its beat. The decision check uses
// the state on entry, so information in the choice itself cannot pass it.
export const knowledgeLimit=300;
export const expectations={
  open:'Explore the difference',both:'Both should know',character:'Only the character should know',
  audience:'Only the audience should know',neither:'Keep both in the dark'
};
export const gameMedium=medium=>medium==='all'||medium==='game';
export const audienceName=medium=>({game:'Player',book:'Reader',film:'Viewer',all:'Audience'})[medium];
export const knowledgeSlots=['decision','character','audience','skip'];

export function orderOf(steps){
  return new Map(steps.map((item,i)=>[item.key,i]));
}
export function knowledgeAt(row,order,medium,position=order.get(row.decision)){
  function knows(reveal){
    if(reveal==='unknown'||position===undefined)return null;
    if(reveal==='opening')return true;
    if(reveal==='hidden')return false;
    if(!order.has(reveal))return null;
    return order.get(reveal)<position;
  }
  const actor=knows(row.character);
  function outcome(other){
    const state=actor===null||other===null?'unknown':actor?other?'both':'character':other?'audience':'neither';
    return {actor,other,state,match:state==='unknown'||row.goal==='open'?null:row.goal===state};
  }
  const full=outcome(knows(row.audience));
  const skip=gameMedium(medium)?outcome(knows(row.skip==='same'?row.audience:row.skip)):null;
  const mismatch=full.match===false||skip?.match===false;
  const uncertain=full.state==='unknown'||skip?.state==='unknown';
  return {position,full,skip,mismatch,uncertain};
}

export function describeState({state},medium){
  return ({unknown:'Timing undecided',both:'Both know',neither:'Neither knows',
    character:'Only the character knows',audience:'Only the '+audienceName(medium).toLowerCase()+' knows'})[state];
}
