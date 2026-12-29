import {fingerprint} from '../subscriptions/host.mjs';
import {meetsGoal,trialFor} from './edit-menu.mjs';

// The replies are independent. Two different choices for one setting are
// alternatives. Test the combined controls from scratch, even when each
// edit passed separately. The creator owns the combined proposal.
function merge(data,need,answers){
  const patch={};
  for(const answer of answers){
    for(const [key,value] of Object.entries(answer.patch)){
      if(data.original[key]===value)continue;
      if(Object.hasOwn(patch,key)&&patch[key]!==value)return {reason:'Different values for the same control'};
      patch[key]=value;
    }
  }
  try{
    const original=trialFor(data.key,data.original);
    const next=trialFor(data.key,{...data.original,...patch});
    if(!meetsGoal(data.key,original,need,next))return {reason:'Together these edits miss the required outcome'};
    if(answers.some(a=>Object.keys(patch).every(k=>patch[k]===(a.patch[k]??data.original[k])))){
      return {reason:'One edit already includes the other'};
    }
    return {patch};
  }catch{
    return {reason:'These changes do not work together in this editor'};
  }
}

const signature=(kind,items)=>fingerprint([kind,...items.map(a=>a.receipt)]);

export function choices(data,need,replies){
  const votes=replies.filter(reply=>reply.receipt);
  const distinct=new Map();
  for(const vote of votes){
    const list=distinct.get(vote.pick)??[];
    list.push(vote);
    distinct.set(vote.pick,list);
  }
  const groups=[...distinct.values()];
  const pairs=[];
  for(const [i,left] of groups.entries()){
    for(const right of groups.slice(i+1)){
      const two=[left[0],right[0]];
      const mix=merge(data,need,two);
      const both=[...left,...right];
      pairs.push({left,right,compare:signature('compare',both),...mix,
        ...(mix.patch&&{mix:signature('mix',both)})});
    }
  }
  const all=groups.length>=3?merge(data,need,groups.map(items=>items[0])):null;
  return {groups,pairs,...(all?.patch&&{together:{receipt:signature('all',votes),patch:all.patch,votes}})};
}

export function combination(offers,receipt){
  const {pairs,together}=offers;
  if(!receipt||typeof receipt!=='string')return;
  if(together?.receipt===receipt)return {kind:'mix',B:together.patch,authors:together.votes};
  for(const {left,right,compare,mix,patch} of pairs){
    if(compare===receipt)return {kind:'compare',A:left[0].patch,B:right[0].patch,
      authors:[...left.map(a=>({...a,side:'A'})),...right.map(b=>({...b,side:'B'}))]};
    if(mix===receipt)return {kind:'mix',B:patch,authors:[...left,...right]};
  }
}
