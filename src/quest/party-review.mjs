import {assemble,partyTurn,opportunities,tieBreaker} from './party-rules.mjs';

export function trace(data,rules,moves){
  const count=rules.size;
  let state=assemble(count,rules.stock);
  const samples=new Map([[0,state]]),moments=[],stats={gifts:0,claims:0,ballots:0};
  let ballot=0,relic=0;
  const progress={Trade:[],Rewards:[],Ballot:[]};
  function advance(before,move){
    return partyTurn(data,before,move.seat,move.action,rules);
  }
  moves.forEach((move,i)=>{
    const step=i+1;
    const {seat,action}=move;
    const label=opportunities(data,state,seat,rules).find(a=>a.key===action&&!a.blocked)?.label;
    if(!label)throw new Error('Move '+step+' does not follow the rules.');
    const after=advance(state,move);
    const player=after.heroes[seat],prior=state.heroes[seat];
    let kind='',why='';
    if(action.startsWith('give')){
      const to=Number(action.slice(-1));
      kind='Trade';stats.gifts++;
      why='P'+(seat+1)+' carried '+prior.stock+' → '+player.stock+'. P'+(to+1)+' carried '+
        state.heroes[to].stock+' → '+after.heroes[to].stock+'. Total supplies stayed the same.';
    }else if(action==='claim'){
      kind='Rewards';stats.claims++;
      why='P'+(seat+1)+' earned '+(player.xp-prior.xp)+' XP. Reward collected. Total '+player.xp+' XP.';
    }else if(action==='first'||action==='second'){
      kind='Ballot';stats.ballots++;
      const votes=after.votes.filter(Boolean),a=votes.filter(v=>v==='first').length,b=votes.length-a;
      why=(state.votes[seat]?'Changed vote. ':'')+'First choice '+a+' · second '+b+' · '+(count-a-b)+' waiting.';
      if(player.end){
        ballot=step;
        why+=' '+(a===b?'P'+(tieBreaker(after,rules)+1)+' settled the tie. ':'')+
          'All '+count+' players received the '+player.end+' outcome.';
      }
    }else if(action==='guide'||action==='unlock'){
      relic=step;
      why='One relic was recovered for the whole party. Anyone can now vote at the tower.';
    }
    if(kind)progress[kind].push(step);
    moments.push({step,seat,action,label,kind,why});
    state=after;
    if(step%32===0)samples.set(step,state);
  });
  function at(step){
    if(!Number.isInteger(step)||step<0||step>moves.length)throw new Error('Choose a recorded move.');
    const low=step-step%32;
    let group=samples.get(low);
    for(let i=low;i<step;i++)group=advance(group,moves[i]);
    return group;
  }
  return {state,moments,stats,progress,at,relic,ballot};
}

// Only structured facts. Leave dialogue, custom labels and access details in Studio.
export function brief(review,rules,step){
  const event=review.moments[step-1],group=review.at(step);
  const verbs={maker:'chose the crafting class',envoy:'chose the diplomacy class',accept:'accepted',decline:'declined',
    gather:'gathered',craft:'crafted',recruit:'recruited',unlock:'used a tool',guide:'followed an ally',
    first:'voted for the first option',second:'voted for the second option',claim:'claimed XP',leave:'crossed the pass'};
  const action=event?.action??'';
  const verb=action.startsWith('give')?'gave 1 unit to P'+(Number(action.slice(-1))+1):
    action.startsWith('go')?'traveled to location '+(Number(action.slice(-1))+1):verbs[action];
  const what=event?'P'+(event.seat+1)+' '+verb+'. '+event.why:'Before play.';
  const counts=group.heroes.map((m,i)=>'P'+(i+1)+' '+m.stock+(m.stock===1?' unit, ':' units, ')+m.xp+' XP'+(m.paid?', paid':'')).join(' / ');
  const prompt={Rewards:'Check reward retries',Ballot:'Check the outcome after reconnect',Trade:'Check both inventories after reconnect'};
  const tie=rules.tie==='Finder'?'Finder breaks ties.':'P1 breaks ties.';
  return 'Co-op move '+step+' of '+review.moments.length+'. '+what+' '+counts+
    '. '+(rules.share==='Meet'?'Trade in person. ':'Trade at a distance. ')+tie+' '+prompt[event?.kind||rules.probe]+
    '. Suggest a change and test.';
}
