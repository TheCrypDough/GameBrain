import {clamp,radians,distance} from './traversal.mjs';

// Coordinates are east/north metres on the same generated 512 m tile.
// The course is cut into the race preview only. No tree or terrain edit
// is written back into the creator's landscape.
const tau=2*Math.PI;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const radius=a=>85+10*Math.sin(3*a)+6*Math.cos(2*a);
export function lineAt(a){
  const r=radius(a),s=Math.sin(a),c=Math.cos(a);
  return {east:s*r,north:c*r,angle:a};
}
const width=12;
export function trackFor(site,plants){
  const gates=Array.from({length:8},(_,i)=>lineAt((i+1)*tau/8));
  const roots=plants.filter(([,x,y])=>Math.abs(Math.hypot(x,y)-radius(Math.atan2(x,y)))>width+4);
  const trees=roots.filter(([kind])=>kind!==2);
  const floor=(x,y)=>Math.max(site.water,site.ground(x,y));
  return {gates,roots,floor,trees,width,water:site.water};
}

export function startRide(course){
  const ride={next:0,elapsed:0,penalty:0,resets:0,complete:false,moving:false};
  launch(course,ride,0);
  return ride;
}
function launch(course,r,a){
  const {east,north}=lineAt(a),ahead=lineAt(a+.15);
  const heading=Math.atan2(ahead.east-east,ahead.north-north);
  Object.assign(r,{east,north,heading,up:course.floor(east,north)+1.45,roll:0,tilt:0,speed:0,
    slip:0,lift:0,turn:0,miss:false,blocked:false,boost:false});
}
export function recover(course,r){
  if(!r.moving||r.complete)return;
  launch(course,r,course.gates[r.next].angle-.32);
  r.resets++;
  r.penalty+=2;
}

// Cross the correct gate plane from behind, inside the two posts.
// A sideways crossing, reverse or a pass beyond the posts never counts.
export function crossing(gate,before,after){
  const s=Math.sin(gate.angle),c=Math.cos(gate.angle);
  const a=before.east*c-before.north*s,b=after.east*c-after.north*s;
  if(a>=0||b<0)return;
  const t=a/(a-b);
  const x=before.east+(after.east-before.east)*t;
  const y=before.north+(after.north-before.north)*t;
  const span=(x-gate.east)*s+(y-gate.north)*c;
  if(Math.abs(span)>width+33)return;
  return Math.abs(span)<=width?'gate':'miss';
}
function assist(r,gate){
  const a=Math.atan2(r.east,r.north);
  const left=wrap(gate.angle-a);
  if(left<-.01)return 0;
  const aim=lineAt(a+Math.min(Math.max(left,.03),.16+Math.max(0,r.speed)*.003));
  const desired=Math.atan2(aim.east-r.east,aim.north-r.north);
  return clamp(wrap(desired-r.heading)*2.5,-1,1);
}

function support(course,r,dt){
  const {floor}=course;
  const s=Math.sin(r.heading),c=Math.cos(r.heading);
  const ahead=d=>floor(r.east+s*d,r.north+c*d);
  const mid=ahead(0),front=ahead(2.1),tail=ahead(-2.1);
  const slope=clamp(Math.atan2(front-tail,4.2),-.68,.68);
  const side=Math.max(floor(r.east+c*1.45,r.north-s*1.45),floor(r.east-c*1.45,r.north+s*1.45));
  const path=Math.max(mid,side,front-1.65*Math.sin(slope),tail+1.65*Math.sin(slope));
  const lead=ahead(r.speed*.16);
  const target=Math.max(path+1.45,lead+.75);
  // Damped vertical suspension. Maintain a hard minimum hull clearance
  // at an abrupt ridge, let the suspension settle on the downhill side.
  r.lift+=((target-r.up)*78-14*r.lift)*dt;
  r.up=Math.max(path+1.05,r.up+r.lift*dt);
  if(r.up<=path+1.05)r.lift=Math.max(0,r.lift);
  r.tilt+=(slope-r.tilt)*(1-Math.exp(-dt*9));
  r.roll+=(-r.turn*clamp(r.speed/32,-.2,1)*.25-r.roll)*(1-Math.exp(-dt*8));
  r.wet=mid===course.water;
}

// Integrate in bounded slices even on a slow renderer. Only running
// simulation time and recovery penalties count in the local trial.
export function drive(course,r,input,weather,seconds,sample){
  if(r.complete||seconds<=0)return;
  const throttle=clamp(input.forward,-1,1),steer=clamp(input.right,-1,1);
  if(!r.moving&&!throttle&&!steer)return;
  r.moving=true;
  const steps=Math.ceil(Math.min(.2,seconds)*90),dt=Math.min(.2,seconds)/steps;
  for(let i=0;i<steps&&!r.complete;i++){
    r.elapsed+=dt;
    const gate=course.gates[r.next];
    const auto=input.help&&!steer&&!r.miss&&throttle>0;
    const wanted=auto?assist(r,gate):steer;
    r.turn+=(wanted-r.turn)*(1-Math.exp(-12*dt));
    const s=Math.sin(r.heading),c=Math.cos(r.heading);
    const drift=weather.windEast*c-weather.windNorth*s;
    const head=weather.windEast*s+weather.windNorth*c;
    const forward=throttle>0;
    r.boost=!!(forward&&input.boost);
    const thrust=forward?(r.boost?27:17):throttle<0?(r.speed>0?-31:-8):0;
    const drag=throttle?(r.wet?.48:.55):1.08;
    r.speed=clamp(r.speed+(thrust-drag*r.speed+head*.065)*dt,-9,r.boost?44:32);
    r.heading=wrap(r.heading+r.turn*dt*(1.95-.6*Math.abs(r.speed)/44));
    r.slip+=(drift*.3-r.turn*r.speed*.74-r.slip*5.8)*dt;
    const east=r.east+(s*r.speed+c*r.slip)*dt,north=r.north+(c*r.speed-s*r.slip)*dt;
    r.blocked=Math.abs(east)>249||Math.abs(north)>249||
      course.trees.some(([,x,y,,h])=>(x-east)**2+(y-north)**2<(1.32+.052*h)**2);
    if(r.blocked){
      r.speed*=-.28;
      r.slip=0;
    }else{
      const event=crossing(gate,r,{east,north});
      r.east=east;
      r.north=north;
      if(event==='gate'){
        r.next++;
        r.miss=false;
        r.complete=r.next===course.gates.length;
      }else if(event==='miss')r.miss=true;
    }
    support(course,r,dt);
    sample?.(r);
  }
}
export function chase(course,r){
  const heading=r.heading-r.turn*.06;
  const range=8+Math.abs(r.speed)*.05;
  const s=Math.sin(heading),c=Math.cos(heading);
  const east=r.east-s*range,north=r.north-c*range;
  let up=r.up+3.2;
  // Test the camera's actual sight line so that a crest behind the
  // craft cannot swallow the chase camera when the ground drops away.
  for(let i=1;i<=8;i++){
    const t=i/8;
    const land=course.floor(r.east-s*range*t,r.north-c*range*t);
    up=Math.max(up,r.up+(land+.6-r.up)/t);
  }
  const aim=r.up+clamp((course.floor(r.east+8*s,r.north+8*c)-r.up)*.37,-1,2.5);
  return {east,north,up,heading:heading/radians,pitch:Math.atan2(aim+1.1-up,range)/radians,lens:15};
}
export function rideStats(course,r){
  const gate=course.gates[r.next];
  const gap=gate?distance(gate,r):0;
  const turn=gate?wrap(Math.atan2(gate.east-r.east,gate.north-r.north)-r.heading)/radians:0;
  return {gap,turn,speed:Math.round(r.speed*3.6),seconds:(r.elapsed+r.penalty).toFixed(2)};
}
