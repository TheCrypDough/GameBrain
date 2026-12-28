import {experienceTrades,experienceGain} from './loops.mjs';
import {act,met,start} from './rules.mjs';

// For reachability, XP above every unlock and the goal is equivalent.
// The displayed replay always uses the actual XP totals.
export function explore(rules,{limit=16000,depth=100}={}){
  const ceiling=Math.max(rules.goal.xp,...rules.moves.map(m=>m.gate));
  const key=s=>s.items.join(',')+';'+Math.min(s.xp,ceiling);
  const initial=start(rules);
  const nodes=[{state:initial,via:null,prior:[],won:false}];
  const seen=new Map([[key(initial),0]]);
  let partial=false;
  const viable=[],trades=experienceTrades(rules);
  let loop=null;
  for(let i=0;i<nodes.length;i++){
    const current=nodes[i];
    if(met(rules.goal,current.state)){
      current.won=true;viable.push(i);continue;
    }
    if(!loop&&trades.length){
      const gain=experienceGain(rules,current.state,trades,depth-current.state.turn);
      if(gain)loop={...gain,entry:path(i)};
    }
    for(let m=0;m<rules.moves.length;m++){
      const child=act(rules,current.state,m);
      if(child.error)continue;
      const id=key(child);
      let j=seen.get(id);
      if(j===undefined){
        if(nodes.length>=limit||child.turn>depth){partial=true;continue;}
        j=nodes.length;
        nodes.push({state:child,via:{parent:i,move:m},prior:[],won:false});
        seen.set(id,j);
      }
      nodes[j].prior.push(i);
    }
  }
  function path(i){
    if(!Number.isInteger(i)||i<0)return null;
    const steps=[];
    while(i){
      const {move,parent}=nodes[i].via;
      steps.push(move);i=parent;
    }
    return steps.reverse();
  }
  const route=path(viable[0]);
  // Reverse traversal from every winning inventory identifies choices
  // that look legal but permanently strand the player, including loops.
  for(let p=0;p<viable.length;p++){
    for(const j of nodes[viable[p]].prior)if(!nodes[j].won){nodes[j].won=true;viable.push(j);}
  }
  return {route,partial,loop,count:nodes.length,trap:partial||!route?null:path(nodes.findIndex(n=>!n.won))};
}
