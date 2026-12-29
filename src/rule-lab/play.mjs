import {circuit,letter,tactics} from './boards.mjs';
import {squad,survival,runmap,crossGate} from './journeys.mjs';

export const editions={
  puzzle:['Relay','Match the pattern','Switch puzzle'],
  tactics:['Last courier','Find a safe ending','Tactical turn'],
  squad:['Gate shift','Bring the crew through','Squad orders'],
  survival:['The return','Make it home','Supply run'],
  runmap:['Afterlight','Keep an unlock','Seeded run'],
  racing:['Overpass','Set a fast lap','Checkpoint run']
};
const ok=value=>{if(!value)throw new Error('Replay this challenge from the start.');};
const end=(view,won,heading,line)=>({...view,signal:won?'won':'lost',heading,line,actions:[]});
const plural=(n,word)=>n+' '+word+(n===1?'':'s');
function relay(s){
  const {masks,toggle}=circuit(s);
  const keys=masks.map((mask,i)=>[letter(i),letter(i),'Flip '+[...mask].flatMap((bit,n)=>bit==='1'?[n+1]:[]).join(', ')]);
  return (state,press)=>{
    const value=press?toggle(state.value,press.charCodeAt(0)-65):s.initial;
    const matches=[...value].filter((bit,i)=>s.target[i]===bit).length;
    const data={value,target:s.target,pressed:press,heading:'Light the pattern',
      line:'Match the row above. A switch flips every lamp on its label.',
      measure:matches+' / '+value.length+' matched',actions:keys,
      tip:'Look at the first lamp that differs. Which switches affect it? Press a switch twice to reverse its effect.',
      trace:(press?'Switch '+press:'Start')+' · '+value};
    if(value===s.target)return end(data,true,'Pattern matched','All '+value.length+' lamps match the goal.');
    return data;
  };
}

function courier(s){
  const {all,timeline,paths}=tactics(s);
  const actions=paths.map(t=>[t.end,'Move to '+t.end,'Preview first']);
  const choices=[...actions,['wait','Wait','Stay on '+s.start]];
  return (state,move)=>{
    const at=move==='confirm'?state.preview:move==='back'?null:move;
    const wait=at==='wait',i=paths.findIndex(t=>t.end===at);
    const option=paths[i],cost=option?.steps?.length??0;
    const allowed=wait||!!option?.allowed,risk=wait?s.start===s.warning:option?.risk;
    const preview=!!at&&move!=='confirm';
    const line=wait?'Wait here for one turn.':option?option.line+'. '+timeline[i].detail:
      'Choose a marked exit to preview. The storm strikes '+s.warning+' at turn end.';
    const destination=option?.end??s.start;
    const name=wait?'Wait at '+s.start:'Move to '+destination;
    const data={all,at:move==='confirm'?destination:s.start,preview:preview?at:null,chosen:at,
      exposed:move==='confirm'&&risk,
      route:timeline[i]?.state??[s.start],heading:preview?name:'Reach a marked exit',
      line,measure:plural(s.budget-(move==='confirm'?cost:0),'point')+' left',
      tip:'Each horizontal or vertical step costs one point. Passing through the storm is safe. Ending a turn there is dangerous.',
      actions:preview?[...(allowed?[['confirm',wait?'End turn':'Take this route','Spend '+cost]]:[]),['back','Change plan']]:choices,
      trace:move==='confirm'?name+' · cost '+cost+' · '+(risk?'exposed':wait?'stayed':'safe'):at?line:'Start · '+s.start};
    if(move==='confirm'){
      if(risk)return end(data,false,'Caught in the storm',destination+' is exposed when the turn ends.');
      if(wait)return end(data,false,'The courier waited','You stayed safe but did not reach an exit.');
      return end(data,true,'Clear of the storm','Reached '+destination+' safely in '+plural(cost,'step')+'.');
    }
    return data;
  };
}

function crossing(s){
  const {timeline}=squad(s);
  return (state,action)=>{
    const index=state?state.index+1:0;
    const step=timeline[index],recall=step.label==='Recall';
    const {past,waiting,home}=step.state;
    if(action&&action!==(recall?'recall-'+s.recall:'advance')){
      const chose=action==='advance'?'Advanced':'Recalled unit '+action.slice(7);
      const why=recall?'Recall unit '+s.recall+' now.':'Wait until '+s.crossed+' have crossed.';
      return end({...state,trace:chose+' · '+why},false,'Order missed',chose+'. '+why);
    }
    const finished=index===timeline.length-1;
    const controls=[['advance',timeline[index+1]?.label==='Wait'?'Wait '+plural(s.delay,'tick'):'Advance','Up to '+s.lanes+' across']];
    if(!home.length)for(const i of waiting)controls.push(['recall-'+i,'Recall '+i]);
    const data={index,waiting,past,home,heading:home.length?'Finish the crossing':'Recall unit '+s.recall+' after '+s.crossed+' cross',
      line:step.line,measure:past.length+' / '+(s.units-1)+' across',actions:controls,
      tip:'Watch the count. The line pauses for your order after '+s.crossed+' crossings. Only the recalled unit leaves the queue.',
      trace:step.line};
    return finished?end(data,true,'Everyone accounted for','Unit '+s.recall+' is home. The other units arrived in order.'):data;
  };
}

function trip(s){
  const {timeline}=survival(s),costs=s.costs.split(' ').map(Number);
  return (state,action)=>{
    const paid=action==='buy'||!!state?.paid;
    const chosen=paid||action==='save'||!!state?.chosen;
    const leg=(state?.leg??0)+Number(action==='go');
    const {label,amount}=timeline[Number(paid)].state[leg+Number(paid)];
    const offered=!chosen&&leg===s.stop;
    const labelCost=n=>n<0?'Pick up '+(-n):'Spend '+n;
    const line=offered?'Buy the optional item before leg '+(leg+1)+'?':
      leg===costs.length?'The last leg is behind you.':labelCost(costs[leg])+' on leg '+(leg+1)+'.';
    const data={leg,amount,costs,chosen,paid,heading:offered?'The optional item':'Keep enough for home',
      line,measure:amount<0?'Short by '+(-amount):plural(amount,'unit')+' left',
      actions:offered?[['buy','Buy item','Spend '+s.price],['save','Keep supplies','Skip the item']]:
        [['go','Travel','Leg '+(leg+1)]],
      tip:'A plus sign along the trail marks a pickup. You may arrive with exactly zero. A later pickup cannot cover an earlier shortage.',
      trace:(action==='save'?'Skip item':action==='buy'?'Buy item':label)+' · '+(amount<0?'short '+(-amount):'stock '+amount)};
    if(amount<0)return end(data,false,'Out of supplies','Short by '+(-amount)+' at '+(action==='buy'?'the purchase':'leg '+leg)+'.');
    return leg===costs.length?end(data,true,paid?'Home with the item':'Home safe',plural(amount,'unit')+' remaining.'):data;
  };
}

function afterlight(s){
  const {layout}=runmap(s).timeline[0].state,lock=layout.indexOf('Lock')+1;
  return (state,action)=>{
    let {at=0,key=false,pickup=false,prize=false,save='',decided=false}=state??{};
    let line='Find the key and open the lock. A restart tests what survives.';
    if(action==='go'){
      at++;decided=false;
      if(layout[at-1]==='Key'){
        key=true;
        save=JSON.stringify({at,pickup,key});
        line='Key claimed. A checkpoint saved your bag.';
      }else if(layout[at-1]==='Lock')line='A lock blocks the way.';
      else if(layout[at-1]==='Optional')line='A side path offers '+s.reward+'.';
      else line='Room '+at+' opens onto the next passage.';
    }else if(action==='claim'||action==='skip'){
      decided=true;
      pickup=action==='claim';
      line=pickup?'You found '+s.reward+'.':'You skipped the side path.';
    }else if(action==='resume'){
      ({at,pickup,key}=JSON.parse(save));
      decided=false;
      line='Back at room '+at+'. One key restored.';
    }else if(action==='unlock'){
      key=false;prize=true;decided=true;
      line='Key spent. Earned '+s.keeps+'.';
    }else if(action==='restart'){
      key=false;pickup=false;at=0;save='';
      line='New run. You kept '+s.keeps+'.';
    }
    const current=layout[at-1],optional=current==='Optional'&&!decided;
    const pack=[key&&'Key',pickup&&s.reward,prize&&s.keeps].filter(Boolean);
    const bag=pack.join(' · ')||'Empty';
    const actions=optional?[['claim','Take '+s.reward],['skip','Pass by']]:
      at===lock&&!prize?[['unlock','Use key']]:at===s.rooms?[['restart','Start next run']]:
        [['go',at?'Next room':'Enter','Room '+(at+1)]];
    if(save&&!prize&&!optional&&action!=='resume')actions.push(['resume','Reload','Checkpoint']);
    const data={layout,at,key,pickup,prize,save,decided,pack,line,heading:at?'Room '+at+' of '+s.rooms:'Follow the key',
      measure:'Seed '+s.seed,actions,tip:'A pickup is optional. A checkpoint restores one key. After opening the lock, start the next run to see what remains.',
      trace:(action==='restart'?'Restart':action==='resume'?'Resume':action==='unlock'?'Unlock':at?'Room '+at:'Start')+' · '+bag};
    return action==='restart'?end(data,true,'A lasting unlock',line):data;
  };
}

function overpass(s){
  const names=Array.from({length:s.gates},(_,i)=>letter(i));
  return (state,action)=>{
    const initial={index:0,laps:0,ignored:0,resets:0};
    const prev=state?.progress??initial;
    let progress=prev,reverse=state?.reverse??false,miss=false;
    const expected=names[prev.index];
    let line='Cross the gates in alphabetical order. Pick a lane.';
    let trace='Start';
    if(action==='gear'){
      reverse=!reverse;
      trace=line=reverse?'Reverse engaged.':'Forward engaged.';
    }else if(action){
      const token=action==='reset'?'R':(reverse?'-':'')+action;
      const step=crossGate(names,prev,token);
      progress=step.state;
      miss=progress.ignored>prev.ignored;
      trace=step.label+' · '+step.line;
      line=miss?'Missed '+expected+'. Reset before it. The timer keeps running.':step.line;
      if(action==='reset')reverse=false;
    }
    const count=Math.min(s.gates,3);
    const lane=(progress.index*7+progress.resets+1)%count;
    const options=Array.from({length:count},(_,n)=>names[(progress.index+n-lane+s.gates)%s.gates]);
    const actions=miss?[['reset','Return to track','Before '+expected]]:
      [...options.map((gate,i)=>[gate,gate,count===2?['Left','Right'][i]:['Left','Middle','Right'][i]]),
        ['gear',reverse?'Drive forward':'Reverse']];
    const data={progress,reverse,options,miss,heading:miss?'Off course':reverse?'In reverse':'Aim for '+names[progress.index],
      line,trace,actions,measure:progress.index+' / '+s.gates+' gates',
      tip:'Reverse crossings earn no credit. If you miss, return to the approach. The clock keeps running until the last gate. Start over to reset the time.'};
    if(progress.laps)return end({...data,measure:s.gates+' / '+s.gates+' gates'},true,'Lap complete',
      plural(progress.resets,'reset')+'. Try again to improve your time.');
    return data;
  };
}

// All decisions, including undo, are discrete. The replay can be checked
// without a browser. Elapsed race time is for the local player only.
const factories={puzzle:relay,tactics:courier,squad:crossing,survival:trip,runmap:afterlight,racing:overpass};
export const actionLimit=128;
export function player(game){
  ok(Object.hasOwn(factories,game.key));
  const advance=factories[game.key](game.settings);
  return events=>{
    ok(Array.isArray(events)&&events.length<=actionLimit);
    const states=[advance(null)],history=[states[0].trace];
    for(const event of events){
      const state=states.at(-1);
      if(event==='undo'){
        ok(states.length>1);
        states.pop();
        history.push('Undo · '+states.at(-1).trace);
      }else{
        ok(state.actions.some(([id])=>id===event));
        const next=advance(state,event);
        states.push(next);history.push(next.trace);
      }
    }
    const latest=states.at(-1);
    return {...latest,history,canUndo:states.length>1&&events.length<actionLimit,steps:states.length-1,limit:events.length===actionLimit};
  };
}
