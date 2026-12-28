import {playLoop} from '../levels/play-loop.mjs';
import {layout,problem,columns,height,cell} from './track.mjs';
import {begin,step,hz} from './physics.mjs';
import {paint} from './art.mjs';

const actions={
  ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',
  ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',
  ShiftLeft:'quiet',ShiftRight:'quiet',Space:'decoy'
};
function explain(input){
  const move=[input.axis>0?'Right':input.axis<0?'Left':'',input.vertical>0?'Down':input.vertical<0?'Up':''].filter(Boolean);
  return (move.join(' + ')||'Wait')+(input.quiet&&move.length?' quietly':'')+(input.press?' + Decoy':'');
}
function inputFor(held,press,target){
  const axis=Number(held.has('right'))-Number(held.has('left'));
  const vertical=Number(held.has('down'))-Number(held.has('up'));
  return {axis,vertical,quiet:held.has('quiet'),press,target};
}
function aim(e,screen){
  const rect=screen.getBoundingClientRect();
  return cell(Math.max(0,Math.min(columns-1,(e.clientX-rect.left)*columns/rect.width)),
    Math.max(0,Math.min(height-1,(e.clientY-rect.top)*height/rect.height)));
}

// Short non-musical transients. Every signal is also shown visually. Create
// the audio context only when the user explicitly asks to hear the effects.
function effects(button){
  let context,enabled=false;
  button.onclick=async()=>{
    if(!globalThis.AudioContext){button.textContent='Sound unavailable';button.disabled=true;return;}
    try{
      context??=new AudioContext();
      if(context.state==='suspended')await context.resume();
      enabled=!enabled;button.setAttribute('aria-pressed',String(enabled));
      button.textContent=enabled?'Sound on':'Sound off';
      if(enabled)play('key','Click');
    }catch{button.disabled=true;button.textContent='Sound unavailable';}
  };
  function play(event,signal){
    if(!enabled||!context||context.state!=='running')return;
    const rate=context.sampleRate;
    const duration=event==='Alert'||event==='caught'?.24:event==='Clear'?.16:.095;
    const data=context.createBuffer(1,Math.floor(duration*rate),rate);
    const row=data.getChannelData(0);
    const weight=event==='key'||event==='flag'?.17:signal==='Static'?1:signal==='Click'?.47:.065;
    let last=0;
    for(let i=0;i<row.length;i++){
      last+=weight*(Math.random()*2-1-last);
      row[i]=last*.38*Math.exp(-4.8*i/row.length);
    }
    const src=context.createBufferSource();
    src.buffer=data;src.connect(context.destination);src.start();
  }
  return play;
}
export function playtest(root,data,leave){
  const sound=effects(root.querySelector('[data-lv-sound]'));
  let event,previous;
  function displayGame({screen,el,run,running,demo,ended}){
    paint(screen,data,run.world,0,{run,trace:el('trace')?.checked});
    const {tick,retries,alerts,delay,keys,world,heat}=run;
    const tally=keys.size+' / '+world.total+' keys · '+alerts+' alerts · '+retries+' retries · '+(tick/hz).toFixed(1)+' s';
    const button=el('pad="decoy"');
    const ready=delay?'Wait '+Math.ceil(delay/hz)+' s':'Decoy';
    if(button.textContent!==ready)button.textContent=ready;
    const info=run.hidden?'In cover':heat==='Clear'?'Unseen':heat;
    const state=run.hidden&&heat!=='Clear'?info+' · '+heat:info;
    const note=run.won?'Escaped':!running&&!ended?'Paused · '+state:
      ended?'End of attempt':(demo?'Watching · ':'')+state+(run.notice?' · '+run.message:'');
    if(running&&previous===run&&event!==run.event)sound(run.cue,data.signal);
    previous=run;event=run.event;
    return {tally,note};
  }
  return playLoop(root,data,leave,{layout,problem,begin,step,hz,actionKey:'decoy',actions,displayGame,explain,inputFor,aim});
}
