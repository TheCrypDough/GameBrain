import {act,met,readRules} from './rules.mjs';

// Look for short XP gains with no net item cost. A pair must
// actually exchange items, so a simple gather + unrelated train is excluded.
export function experienceTrades(rules){
  const options=[];
  for(const [a,first] of rules.moves.entries()){
    if(first.xp&&first.pay.every((n,i)=>n===first.gain[i]))options.push([a]);
    if(!first.pay.some(Boolean))continue;
    for(const [b,last] of rules.moves.entries()){
      if(a===b||!(first.xp+last.xp)||!last.pay.some(Boolean))continue;
      if(first.pay.every((n,i)=>first.gain[i]+last.gain[i]>=n+last.pay[i])&&
        first.gain.some((n,i)=>n>first.pay[i]&&last.pay[i]>last.gain[i]))options.push([a,b]);
    }
  }
  return options;
}
export function experienceGain(rules,state,options,room){
  for(const steps of options){
    if(steps.length>room)continue;
    let end=state;
    for(const index of steps){
      end=act(rules,end,index);
      if(end.error)break;
    }
    if(end.error||end.xp===state.xp||met(rules.goal,end))continue;
    const gain=end.items.map((n,i)=>n-state.items[i]);
    return {steps,gain,xp:end.xp-state.xp};
  }
  return null;
}

// Offer a one-field alternative. Require a real exchange, keep every
// payment and change one return amount until the loop costs one item.
export function chargeTrade(rules,loop){
  if(loop.steps.length!==2)return null;
  for(const i of loop.steps.toSorted((a,b)=>rules.moves[a].xp-rules.moves[b].xp)){
    const move=rules.moves[i];
    const at=move.gain.findIndex((gain,j)=>gain>loop.gain[j]&&gain>move.pay[j]);
    if(at<0)continue;
    const copy=structuredClone(rules);
    copy.moves[i].gain[at]-=loop.gain[at]+1;
    try{
      readRules(copy);
      return {index:i,resource:at,value:copy.moves[i].gain[at]};
    }catch{continue;}
  }
  return null;
}
