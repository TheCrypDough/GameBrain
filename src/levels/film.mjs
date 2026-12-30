// Only a packaged game with clips has a player. Replays and human input
// share this code. Seeking, importing a save and editing do not fire events.
const cinema=()=>globalThis.GameBrainCinematics;
export const screening=()=>Boolean(cinema()?.active);
let hear,advise;
export function listenForHints(listener){advise=listener;}
export function listenForActions(listener){hear=listener;}
export function playEvents(events,after,sounds=events){
  if(sounds.length)hear?.(sounds);
  const player=cinema();
  // Wait for the entire clip sequence (including Skip) before timing a hint.
  // An edit or muting during the cut also invalidates the pending hint.
  const audience=advise;
  const show=()=>{if(sounds.length&&audience===advise)audience?.(sounds);};
  if(!player){show();return false;}
  if(player.active)return false;
  // Two things can happen on one tick, e.g. the first pulse lights the
  // last beacon. Preserve event order without advancing the game twice.
  let next=0;
  function start(){
    while(next<events.length){
      const result=player.play(events[next++]);
      if(player.active){
        const finish=()=>{if(!start()){show();after?.();}};
        Promise.resolve(result).then(finish,finish);
        return true;
      }
    }
    return false;
  }
  const playing=start();
  if(!playing)show();
  return playing;
}
// A story-linked arrival needs to distinguish a full viewing from a
// skip. Return to the written clue before any gameplay hint starts.
export function locationFilm(event,done){
  const player=cinema();
  if(!player||player.active)return false;
  const result=player.play(event);
  if(!player.active)return false;
  Promise.resolve(result).then(reason=>done(reason!=='ended'),()=>done(true));
  return true;
}

export function move(action,result){
  cinema()?.reportMove?.(action,result);
}

// Observe the result of one accepted tick, never raw controls. A clip
// interrupts the fixed-step loop before it can consume another tick.
export function stepWithFilm(step,run,input,after,auto){
  if(!cinema()&&!hear&&!advise){step(run,input);return false;}
  const {flag,retries,alerts,shots,onFloor,won}=run;
  const stars=run.stars?.size,keys=run.keys?.size,lit=run.lit?.size;
  const jumped=step(run,input);
  const events=[];
  if(stars===0&&run.stars.size)events.push('star');
  if(keys===0&&run.keys.size)events.push('key');
  if(alerts===0&&run.alerts)events.push('alert');
  if(flag!==run.flag)events.push('checkpoint');
  if(retries!==run.retries)events.push(run.keys?'caught':'retry');
  if(shots===0&&run.shots)events.push('pulse');
  if(lit===0&&run.lit.size)events.push('light');
  if(lit!=null&&lit<run.world.total&&run.lit.size===run.world.total)events.push('ready');
  if(run.won)events.push('won');
  const action=input.press?(run.keys?'Use decoy':'Jump'):run.shots>shots?'Pulse':
    input.axis||input.vertical||input.forward||input.strafe?'Move':input.turn||input.tilt?'Aim':null;
  if(!auto&&action)move(action,events.join(', ')||'In play');
  if(!hear&&!advise)return events.length>0&&playEvents(events,after);
  // A later leap or pickup can sound again even when the matching
  // introduction has already screened. Never send these to the film.
  const sounds=[];
  if(stars!=null){
    if(jumped)sounds.push('jump');
    if(!onFloor&&run.onFloor&&retries===run.retries)sounds.push('land');
    if(run.stars.size>stars)sounds.push('collect');
  }
  if(keys!=null&&run.keys.size>keys)sounds.push('pickup');
  if(run.alerts>alerts)sounds.push('spotted');
  if(run.shots>shots)sounds.push('fire');
  if(lit!=null&&run.lit.size>lit)sounds.push('beacon');
  for(const event of events)if(['checkpoint','caught','retry','ready'].includes(event))sounds.push(event);
  if(!won&&run.won)sounds.push('won');
  return (events.length>0||sounds.length>0)&&playEvents(events,after,sounds);
}
