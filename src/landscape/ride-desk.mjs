import {trackFor,startRide,drive,recover,chase,rideStats,lineAt} from './rally.mjs';
import {rallyModel} from './skimmer.mjs';
import {rideRecorder} from './ride-reel.mjs';
import {replayDesk} from './replay-desk.mjs';

function mapPath(canvas,course){
  const ctx=canvas.getContext('2d');
  const dot=(p,r,color)=>{
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.arc(p.east,-p.north,r,0,2*Math.PI);
    ctx.fill();
  };
  return ride=>{
    ctx.setTransform(1,0,0,1,120,120);
    ctx.clearRect(-120,-120,240,240);
    ctx.fillStyle='#0a141cba';
    ctx.fillRect(-120,-120,240,240);
    ctx.beginPath();
    for(let i=0;i<=144;i++){
      const p=lineAt(i*Math.PI/72);
      ctx.lineTo(p.east,-p.north);
    }
    ctx.lineWidth=6;
    ctx.strokeStyle='#adc4cb';
    ctx.stroke();
    course.gates.forEach((gate,i)=>dot(gate,i===ride.next?12:7,i<ride.next?'#67deae':i===ride.next?'#ffc248':'white'));
    ctx.translate(Math.max(-110,Math.min(110,ride.east)),Math.max(-110,Math.min(110,-ride.north)));
    ctx.rotate(ride.heading);
    ctx.beginPath();
    ctx.moveTo(0,-18);
    ctx.lineTo(12,14);
    ctx.lineTo(0,9);
    ctx.lineTo(-12,14);
    ctx.closePath();
    ctx.fillStyle='#53f3ff';
    ctx.strokeStyle='#131c23';
    ctx.lineWidth=4;
    ctx.stroke();
    ctx.fill();
  };
}

// Borrow the same renderer for one drive. The walk, cast, map, cues,
// camera track and environment clock are kept out of the simulation.
export function driveDesk(root,{mountTrim,scene,site,plants,surface,paint,clock,pause,schedule,focus,restore,crossing}){
  const get=key=>root.querySelector('[data-ride-'+key+']');
  const course=trackFor(site,plants);
  let ride=startRide(course),help=true,boost=false;
  let reel=rideRecorder(ride);
  const map=mapPath(get('map'),course);
  const label=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
  const note=get('note'),assist=get('help'),fast=get('boost'),returnGate=get('recover');
  const screen=root.querySelector('[data-tr-screen]');
  const controls=screen.getAttribute('aria-describedby');
  const top=root.querySelector('[data-tr-time]');
  const title=root.querySelector('.tr-body h2'),oldTitle=title.textContent;
  const arrow=get('compass'),review=get('try');
  const replay=replayDesk(root,{mountTrim,get,screen,course,paint,clock,pause,schedule,focus});
  review.onclick=()=>{if(ride.moving)replay.open(reel.pictures());};
  function buttons(){
    assist.setAttribute('aria-pressed',String(help));
    assist.textContent=help?'Steering assist on':'Steering assist off';
    fast.setAttribute('aria-pressed',String(boost));
  }
  assist.onclick=()=>{help=!help;buttons();schedule();};
  fast.onclick=()=>{boost=!boost;buttons();};
  returnGate.onclick=()=>{
    if(!ride.moving||ride.complete)return;
    recover(course,ride);
    reel.sample(ride);
    schedule();
    focus();
    crossing('rejoin','Gate '+(ride.next+1)+' · +2 s');
  };
  function draw(){
    if(replay.active())return replay.draw();
    review.disabled=!ride.moving;
    const {gap,speed,turn,seconds}=rideStats(course,ride);
    const target='Gate '+(ride.next+1)+' / '+course.gates.length;
    const side=Math.abs(turn)<=8?'Ahead':turn>0?'Right':'Left';
    const done=ride.complete;
    label(get('target'),done?'Finish · '+seconds+' s':target+' · '+Math.round(gap)+' m');
    arrow.toggleAttribute('hidden',done);
    arrow.querySelector('path').setAttribute('transform','rotate('+Math.round(turn)+')');
    arrow.setAttribute('aria-label',side+' · '+Math.abs(Math.round(turn))+'° to gate');
    label(get('speed'),done?ride.resets+(ride.resets===1?' recovery':' recoveries'):speed+' km/h · '+seconds+' s');
    label(note,done?'Lap complete. Restart to try for a faster time.':
      !ride.moving?help?'Hold Go to follow the gold gates. Steer at any time.':'Hold Go and steer through the gold gates.':
      ride.blocked?'Obstacle. Reverse or return to the next gate.':
      ride.miss||gap>12&&Math.abs(turn)>115?'Missed the approach. Turn around or return to the gate.':
      side+' · '+target+(help?' · Assisted':' · Manual'));
    returnGate.disabled=!ride.moving||done;
    top.hidden=done||!ride.moving;
    map(ride);
    paint(chase(course,ride),{ride},clock+ride.elapsed);
  }
  function reset(){
    pause();
    replay.close();
    ride=startRide(course);
    reel=rideRecorder(ride);
    schedule();
  }
  scene.setPlayer(world=>rallyModel(world,course));
  scene.setPlants(course.roots,surface);
  root.classList.add('tr-racing');
  title.textContent='Time trial';
  screen.setAttribute('aria-label','Hovercraft chase camera');
  screen.setAttribute('aria-describedby','ride-controls');
  buttons();
  return {
    draw,reset,done:()=>ride.complete,reviewing:replay.active,stopReview:replay.stop,
    advance(input,dt,weather){
      const forward=input.forward||input.tilt||0,right=input.right||input.pan||0;
      const prior=ride.next;
      drive(course,ride,{forward,right,boost:boost||input.boost,help},weather(clock+ride.elapsed),dt,reel.sample);
      if(ride.complete)pause();
      if(ride.next!==prior){
        const name=ride.complete?'lap':ride.next===1?'first-gate':ride.next===4?'halfway':null;
        crossing(name,ride.complete?'Lap complete':'Gate '+ride.next);
      }
    },
    close(){
      replay.dispose();
      root.classList.remove('tr-racing');
      screen.setAttribute('aria-describedby',controls);
      top.hidden=false;
      title.textContent=oldTitle;
      assist.onclick=fast.onclick=returnGate.onclick=review.onclick=null;
      scene.setPlayer(null);
      restore();
    }
  };
}
