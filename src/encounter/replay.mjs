import {begin,advance,input,ended,fresh,labels,lanes,moves,span,tickRate,stepFrames} from './rules.mjs';

// At tick N all its actions are applied in order before the next advance.
// Keep the last displayed tick, including a counter on the winning frame.
export const lastTick=tickRate*30-1;
export const inputLimit=360;
export const ruleVersion=1;
export const teams={
  teach:['Playability','Which cue should a new player see before this moment?'],
  debug:['Debugging & QA','Choose a guard experiment and predict contact. The game runs it.'],
  combat:['Combat design','Suggest one timing change to test on this exact run.'],
  cut:['Editorial','Choose a cut around this moment with a reason for both handles.'],
  sound:['Sound','Plan one audible cue and its start tick relative to this event.']
};

export function record(data){
  if(!data||Array.isArray(data)||typeof data!=='object'||Object.keys(data).length!==3||
     data.rules!==ruleVersion||!Number.isSafeInteger(data.last)||data.last<0||data.last>lastTick||
     !Array.isArray(data.actions)||data.actions.length>inputLimit)throw new Error('Check the recorded run.');
  let previous=0;
  const actions=data.actions.map(item=>{
    if(!Array.isArray(item)||item.length!==2||!Number.isSafeInteger(item[0])||
       item[0]<previous||item[0]>data.last||!moves.includes(item[1]))throw new Error('Check the order and type of moves.');
    previous=item[0];
    return [item[0],item[1]];
  });
  return {rules:data.rules,last:data.last,actions};
}

export function replay(config,data){
  const {actions,last}=record(data);
  const frames=[],cues=[],state=fresh();
  begin(state,config);
  let index=0,opening=0;
  for(let tick=0;tick<=last;tick++){
    if(tick){
      if(ended(state))throw new Error('The recording extends beyond the end of the encounter.');
      advance(state,config);
    }
    if(state.phase==='warning'&&state.frame===0)opening=tick;
    const attempts=[];
    while(index<actions.length&&actions[index][0]===tick){
      if(ended(state))throw new Error('Moves cannot follow the final result.');
      const key=actions[index++][1];
      attempts.push({key,accepted:input(state,config,key)});
    }
    const {events,...rest}=state;
    const frame={...rest,attempts,opening};
    frames.push(frame);
    const before=frames[tick-1];
    if(!before||frame.phase!==before.phase||attempts.length||frame.health!==before.health||tick===last)cues.push(tick);
  }
  return {frames,cues,last};
}

export function describe(frame){
  const {attempts,phase,turn,frame:n,message,x}=frame;
  const keys=attempts.map(a=>a.key+(a.accepted?'':' (ignored)')).join(', ');
  return {moment:`Round ${turn} · ${labels[phase]} +${n}`,
    detail:keys||message,lane:lanes[x]+(frame.travel?' bound':'')};
}

export function coaching(config,state){
  const warning=config.warning+(state.turn===1?30:0),first=warning-config.guard;
  if(state.shield>=0){
    const early=first-state.shield;
    const range=`ticks ${state.opening+first}–${state.opening+warning-1}`;
    if(early>0)return `Guard came ${early} tick${early===1?'':'s'} (${Math.round(early*1000/tickRate)} ms) early. Aim for ${range}.`;
    return `Guard timed at tick ${state.opening+state.shield}. The window is ${range}.`;
  }
  if(state.phase==='warning'){
    if(state.frame<first)return `Guard opens in ${first-state.frame} ticks. A full lane change takes ${stepFrames}.`;
    return `Guard is open. ${warning-state.frame} ticks until contact.`;
  }
  if(state.hit)return 'A hit blocks this counter. Clear the lane or guard during the warning.';
  if(state.phase==='recovery'&&!state.countered)return `${config.recovery-state.frame} ticks to counter.`;
  return state.result;
}

// Replace the guards in one round only. Execute the actual encounter rules
// until contact resolves. If recording stopped earlier, no new inputs follow.
export function guardTrial(config,run,tick,press){
  const {opening,turn}=run.frames[tick];
  const contact=opening+config.warning+(turn===1?30:0);
  const first=contact-config.guard,end=contact+config.impact;
  if(press!==null&&(!Number.isInteger(press)||press<opening||press>=contact))throw new Error('Choose a warning tick.');
  const start=run.frames[opening];
  const state={...start,events:[],shield:-1};
  // The first frame already includes its non-guard actions. Guard counts
  // are independent of movement on that frame.
  while(state.total<end&&!ended(state)){
    const at=state.total;
    if(at>opening){
      for(const action of run.frames[at]?.attempts??[]){
        if(action.key!=='guard')input(state,config,action.key);
      }
    }
    if(at===press)input(state,config,'guard');
    advance(state,config);
  }
  return {opening,first,contact,press,result:state.result,hearts:state.health,extended:state.total>run.last};
}

export function guardProof(config,run,tick){
  const frame=run.frames[tick];
  const first=frame.opening+config.warning+(frame.turn===1?30:0)-config.guard;
  const justBefore=guardTrial(config,run,tick,first-1);
  const at=guardTrial(config,run,tick,first);
  const recorded=frame.shield<0?'No guard yet.':`Guard ${frame.opening+frame.shield}${frame.shield+frame.opening<first?
    ' · '+(first-frame.shield-frame.opening)+' ticks early':' in time'}.`;
  const range=`${first}–${at.contact-1}`;
  const result=`${first-1} ${justBefore.result} / ${first} ${at.result}`;
  const extended=at.extended||justBefore.extended;
  return {first,contact:at.contact,recorded,extended,range,result,
    text:`${recorded} Window ${range}. Single guard trials${extended?' (wait after end)':''}: ${result}.`};
}

export function briefAt(data,run,tick,team){
  const {frames,last}=run,frame=frames[tick];
  if(!Number.isInteger(tick)||!frame||!Object.hasOwn(teams,team))throw new Error('Choose a recorded tick and crew.');
  const {moment,lane}=describe(frame);
  const near=[];
  for(let i=tick;i>=0&&near.length<3;i--){
    for(let k=frames[i].attempts.length-1;k>=0&&near.length<3;k--){
      const a=frames[i].attempts[k];
      near.unshift(i+' '+a.key+(a.accepted?'':' ignored'));
    }
  }
  const remaining=span(frame,data)-frame.frame;
  const proof=guardProof(data,run,tick);
  const marked=frame.target.map(k=>lanes[k]).join('/');
  const facts=[
    `${data.creature} · ${data.pattern} 60Hz, tick ${tick}/${last}. ${moment}.`,
    `${lane}, marked ${marked}. ${frame.health} hearts, ${frame.points}/${data.goal} counters.`,
    `Warning ${data.warning} (+30 first), contact ${data.impact}, recovery ${data.recovery}.`,
    ended(frame)?'Finished.':`${remaining} ticks left.`,
    proof.text
  ].join(' ');
  // Fit the Workspace brief without cutting off evidence or omitting the
  // task. If needed, leave out the oldest input, never a partial input.
  const text=()=>facts+' Recent inputs: '+(near.join(', ')||'none')+'. '+teams[team][1];
  while(near.length>1&&text().length>420)near.shift();
  return text();
}
