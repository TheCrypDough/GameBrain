// Only a packaged game with clips has a player. Replays and human input
// share this code. Seeking, importing a save and editing do not fire events.
const cinema=()=>globalThis.GameBrainCinematics;
export const screening=()=>Boolean(cinema()?.active);
export function playEvents(events,after){
  const player=cinema();
  if(!player||player.active)return false;
  // Two things can happen on one tick, e.g. the first pulse lights the
  // last beacon. Preserve event order without advancing the game twice.
  let next=0;
  function start(){
    while(next<events.length){
      const result=player.play(events[next++]);
      if(player.active){
        const finish=()=>{if(!start())after?.();};
        Promise.resolve(result).then(finish,finish);
        return true;
      }
    }
    return false;
  }
  return start();
}
export function move(action,result){
  cinema()?.reportMove?.(action,result);
}

// Observe the result of one accepted tick, never raw controls. A clip
// interrupts the fixed-step loop before it can consume another tick.
export function stepWithFilm(step,run,input,after,auto){
  if(!cinema()){step(run,input);return false;}
  const {flag,retries,alerts,shots}=run;
  const stars=run.stars?.size,keys=run.keys?.size,lit=run.lit?.size;
  step(run,input);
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
  return events.length>0&&playEvents(events,after);
}
