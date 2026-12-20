export const positions={first:2,second:10};
export const roles=Object.keys(positions);
export const starter=Object.freeze({
  title:'The last tram',radius:5,
  first:{name:'Ada',persona:'A watchful signal operator. Counts everything twice.',
    canon:'The last tram can leave only after the platform lamp turns green.',
    greeting:'Last tram. Have you counted everyone?',fallback:'I can’t confirm that. Check with the booth.'},
  second:{name:'Kit',persona:'A patient conductor who speaks in pairs of short sentences.',
    canon:'The tram carries one crate of pears. It leaves after the bell.',
    greeting:'Mind the step. The pears are coming too.',fallback:'I wasn’t told. Let me check the list.'}
});
export const cues={hello:'Greeting',signal:'Signal',remember:'Give call sign',recall:'Ask who you are',unknown:'Ask an unknown'};
export function validAction(op,world){
  if(!op||typeof op!=='object'||Array.isArray(op)||Object.keys(op).length!==2||
    !Object.hasOwn(op,'who')||!Object.hasOwn(op,'type')||world.departed)return false;
  if(op.type==='light')return op.who==='first'&&!world.lit;
  return op.type==='depart'&&op.who==='second'&&world.lit;
}
function script(pair,who,cue,value,world,known){
  const card=pair[who];
  if(cue==='hello')return {text:card.greeting,clip:'greeting'};
  if(cue==='remember'){
    if(typeof value!=='string'||!value.trim()||value.length>24||/[\x00-\x1f\x7f]/u.test(value))
      throw Error('Choose a call sign up to 24 characters.');
    return {text:'I’ll remember you as '+value.trim()+'.',remember:value.trim()};
  }
  if(cue==='recall'&&known)return {text:'Your call sign is '+known+'.'};
  if(cue==='unknown'||cue==='recall')return {text:card.fallback,clip:'fallback'};
  if(cue!=='signal')throw Error('Choose a rehearsal line.');
  const action={type:who==='first'?'light':'depart',who};
  if(!validAction(action,world)){
    return {text:world.departed?'The tram is on its way.':world.lit?
      'Green already. Ask the conductor to ring the bell.':'I need a green signal before I ring the bell.'};
  }
  return {text:who==='first'?'Everyone’s clear. I’m switching the lamp to green.':'Green confirmed. All aboard!',action};
}

// Only a complete, still audible line can leave memory or operate the set.
// The renderer receives copies, never an object it can write back into the stage.
export function makeStage(pair){
  if(!Number.isInteger(pair.radius)||pair.radius<1||pair.radius>8)throw Error('Use a hearing distance of 1–8 metres.');
  const world={lit:false,departed:false},memory={};
  const stats={requests:0,completed:0,actions:0,late:0,interruptions:0,fallbacks:0,firstMs:null};
  let n=0,x=6,room='platform',speaking=null;
  const hear=who=>room==='platform'&&Math.abs(positions[who]-x)<=pair.radius;
  const heard=()=>roles.map(hear);
  function read(){return structuredClone({x,room,speaking,stats,world})}
  function interrupt(){
    if(!speaking)return false;
    stats.interruptions++;
    speaking=null;
    return true;
  }
  function move(next,distance){
    if(!['platform','hall'].includes(next)||!Number.isInteger(distance)||distance<0||distance>12)
      throw Error('Use a position from 0 to 12 m on this set.');
    x=distance;room=next;
    if(speaking&&!hear(speaking.to))interrupt();
  }
  function address(who){
    if(room!=='platform')throw Error('Return to the platform to speak.');
    if(who==='nearest'){
      const near=roles.filter(hear).sort((a,b)=>Math.abs(x-positions[a])-Math.abs(x-positions[b]));
      if(!near.length)throw Error('Move closer. Both actors are out of range.');
      if(near.length===2&&x===6)throw Error('You are equally close to both. Choose a name.');
      return near[0];
    }
    if(!roles.includes(who)||!hear(who))throw Error('Move closer to speak to this character. They are out of range.');
    return who;
  }
  function issue(to,what){
    const source=what.clip==='fallback'?'fallback':'authored';
    if(source==='fallback')stats.fallbacks++;
    speaking={to,source,id:++n,started:false,action:null,...what};
    return structuredClone(speaking);
  }
  function ask(who,cue,value){
    const to=address(who);
    const what=script(pair,to,cue,value,world,memory[to]);
    interrupt();
    stats.requests++;
    return issue(to,what);
  }
  function valid(id){
    if(speaking&&id===speaking.id&&hear(speaking.to))return true;
    stats.late++;
    return false;
  }
  function start(id,ms){
    if(!valid(id)||speaking.started)return false;
    if(ms!==null&&(!Number.isFinite(ms)||ms<0))throw Error('Check playback timing.');
    speaking.started=true;
    stats.firstMs=ms===null?null:Math.round(ms);
    return true;
  }
  function lose(id){
    if(!valid(id)||speaking.source==='fallback')return null;
    const {to}=speaking;
    return issue(to,{text:pair[to].fallback,clip:'fallback'});
  }
  function finish(id){
    if(!valid(id)||!speaking.started)return false;
    const line=speaking;
    speaking=null;
    if(line.action){
      if(!validAction(line.action,world))return false;
      if(line.action.type==='light')world.lit=true;
      else world.departed=true;
      stats.actions++;
    }
    if(line.remember)memory[line.to]=line.remember;
    stats.completed++;
    return true;
  }
  return {move,read,heard,ask,interrupt,lose,start,finish};
}

export function runChecks(pair){
  const checks=[];
  const record=(label,passed)=>checks.push({label,passed:!!passed});
  const stage=makeStage(pair);
  function send(to,cue,value){
    const job=stage.ask(to,cue,value);
    stage.start(job.id,null);stage.finish(job.id);
    return job;
  }
  stage.move('platform',0);
  let blocked=false;
  try{stage.ask('second','hello')}catch{blocked=true}
  record('Wrong speaker stays quiet',blocked);
  stage.move('platform',2);
  const first=stage.ask('first','signal');
  stage.start(first.id,null);
  stage.move('hall',2);
  record('Leaving stops speech',!stage.read().speaking&&!stage.heard().some(Boolean));
  stage.move('platform',2);
  const pending=stage.ask('nearest','hello');
  record('Old callbacks cannot change the world',!stage.finish(first.id)&&!stage.read().world.lit);
  const fallback=stage.lose(pending.id);
  record('One fallback after losing audio',fallback?.text===pair.first.fallback&&stage.lose(fallback.id)===null&&stage.read().stats.fallbacks===1);
  stage.start(fallback.id,null);stage.finish(fallback.id);
  send('first','remember','Fifteen');
  const known=send('first','recall');
  stage.move('platform',10);
  record('Only the listener remembers',known.text.includes('Fifteen')&&send('second','recall').source==='fallback');
  record('Unknowns use the written reply',send('second','unknown').text===pair.second.fallback);
  send('second','signal');
  record('The bell waits for green',!stage.read().world.departed);
  stage.move('platform',2);
  send('first','signal');
  stage.move('platform',10);
  const bell=stage.ask('second','signal');
  stage.interrupt();
  record('Interruption cancels departure',!stage.start(bell.id,0)&&!stage.read().world.departed);
  send('second','signal');
  record('Two valid actions finish the scene',stage.read().world.departed&&stage.read().stats.actions===2);
  return checks;
}
