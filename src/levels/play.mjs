import {advanceAction} from './player-drawing.mjs';
import {layout,problem} from './track.mjs';
import {begin,step,hz} from './physics.mjs';
import {mapStrip,paint} from './art.mjs';

import {playLoop} from './play-loop.mjs';

function displayGame({screen,el,data,run,running,demo,ended},cast){
  const strip=el('map');
  paint(screen,data,run.world,run.camera,{run,cast,trace:el('trace')?.checked});
  if(strip)mapStrip(strip,data,run.world,run.camera,run);
  const tally=run.stars.size+' / '+run.world.total+' sparks · '+run.retries+' retries · '+(run.tick/hz).toFixed(1)+' s';
  const note=demo?run.won?'Gate reached':ended?'Last safe point':running?'Watching route':'Route paused':run.won?'Gate reached. Try for every spark.':!running?'Paused':run.flash?
    (run.flag===data.start?'Back at the start':'Back at your flag'):run.flag===data.start?'Reach the gate':'Flag reached';
  return {tally,note};
}
function explain(input){
  return (input.axis>0?'Right':input.axis<0?'Left':'Still')+
    (input.press?' + Jump':input.held?' + Hold':'');
}
export function playtest(root,data,leave,getCast=()=>null){
  const actions={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',KeyW:'jump',ArrowUp:'jump',Space:'jump'};
  return playLoop(root,data,leave,{
    layout,problem,begin,hz,actionKey:'jump',actions,explain,
    displayGame:context=>displayGame(context,getCast()),
    step(run,input){
      const jumped=step(run,input);
      const cast=getCast();
      if(cast)advanceAction(run,cast.slots);
      return jumped;
    },
    inputFor(held,press){
      return {axis:Number(held.has('right'))-Number(held.has('left')),press,held:held.has('jump')};
    }
  });
}
