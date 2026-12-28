import {start,act,met,describe} from './rules.mjs';

const key=name=>name.normalize('NFKC').toLowerCase();
const indexByName=rows=>new Map(rows.map((row,i)=>[key(row.name),i]));

// Follow the named actions from the earlier game. Index order can change
// between drafts, and a missing name must never pick a different action.
export function followRun(baseline,model){
  const lookup=indexByName(model.moves);
  const path=[];
  let state=start(model);
  for(const step of baseline.steps){
    const name=baseline.rules.moves[step].name;
    const done=met(model.goal,state);
    if(done)return {path,won:true,reason:'This version already wins before '+name+'.'};
    const index=lookup.get(key(name));
    if(index===undefined)return {path,won:false,reason:'No action named '+name+'.'};
    const next=act(model,state,index);
    if(next.error)return {path,won:false,reason:name+' · '+next.error};
    path.push(index);
    state=next;
  }
  return {path,won:met(model.goal,state),reason:null};
}

export function changes(left,right){
  const rows=[];
  function different(name,from,to){
    if(from!==to)rows.push({name,from,to});
  }
  function compare(oldItems,newItems,show){
    const old=indexByName(oldItems),next=indexByName(newItems);
    for(const id of new Set([...old.keys(),...next.keys()])){
      const a=oldItems[old.get(id)],b=newItems[next.get(id)];
      different((b??a).name,a?show(left,a):'Absent',b?show(right,b):'Absent');
    }
  }
  different('Goal',describe(left,left.goal.items,left.goal.xp),describe(right,right.goal.items,right.goal.xp));
  compare(left.stock,right.stock,(_,r)=>'Start '+r.initial+' · Limit '+r.cap);
  compare(left.moves,right.moves,(rules,m)=>
    (describe(rules,m.pay)||'Free')+' → '+(describe(rules,m.gain,m.xp)||'Spent')+(m.gate?' at '+m.gate+' XP':''));
  return rows;
}

export const turns=n=>n+' turn'+(n===1?'':'s');
export function outcome(report){
  if(report.route)return (report.partial?'Known path · ':'')+turns(report.route.length);
  return report.partial?'Search inconclusive':'No solution';
}
export function compareRequest(before,after,reference,target){
  const timing=target?'Aim for a shortest path of '+turns(Number(target))+'. ':'Compare the pace and preserve a winning route. ';
  const cost=after.loop?'Avoid earning XP without spending any items. ':before.loop?'Keep the no-cost XP exchange out. ':'';
  const risk=after.trap?'Leave a way to recover from a bad choice. ':'';
  const recorded=reference.reason?'Earlier run stops after '+turns(reference.path.length)+'. ':
    reference.path.length?'Earlier run '+(reference.won?'still wins. ':'falls short. '):'';
  return timing+'Earlier game · '+outcome(before)+'. Active draft · '+outcome(after)+'. '+cost+risk+recorded;
}
