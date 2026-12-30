import {exits} from './track.mjs';
import {begin,turn,actions} from './rules.mjs';

// Route through the creator's actual map and press only legal controls.
// Keep the play history separate so a rehearsal never overwrites a run.
function path(d,start,goal){
  const queue=[[start]],seen=new Set([start]);
  for(const line of queue){
    const at=line.at(-1);
    if(at===goal)return line.slice(1);
    for(const to of exits(d,at))if(!seen.has(to)){
      seen.add(to);queue.push([...line,to]);
    }
  }
  throw new Error('Join the roads before rehearsing.');
}
export function rehearse(d,hero,outcome,invitation='accept'){
  if(!['maker','envoy'].includes(hero)||!['first','second'].includes(outcome)||
    !['accept','decline','skip'].includes(invitation))throw new Error('Choose a quest route.');
  let m=begin();
  const tape=[];
  function press(key){
    const {label}=actions(d,m).find(row=>row.key===key);
    m=turn(d,m,key);
    tape.push({key,label,after:m});
  }
  function go(dest){
    for(const i of path(d,m.here,dest))press('go'+i);
  }
  function earn(maker){
    const need=maker?d.cost-Number(m.hero==='maker'):d.favor-Number(m.hero==='envoy');
    if(need>m.stock){
      go(1);while(m.stock<need)press('gather');
    }
    go(maker?2:3);press(maker?'craft':'recruit');
  }
  press(hero);
  if(invitation!=='skip')press(invitation);
  earn(hero==='maker');
  go(4);press(hero==='maker'?'unlock':'guide');
  go(5);press(outcome);go(0);press('claim');
  if(m.xp<d.gateXP)earn(hero!=='maker');
  go(6);press('leave');
  return tape;
}

// Use the live rules even when a specialist wrote a different prediction.
// This is also the route rehearsal used by the editor's play shortcut.
export function routeResult(data,end,hero='maker'){
  const path=rehearse(data,hero,end,hero==='maker'?'decline':'skip');
  const paid=path.find(step=>step.key==='claim').after.xp;
  return {paid,missing:Math.max(0,data.gateXP-paid),turns:path.length};
}
