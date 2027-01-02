import {chase} from './rally.mjs';
import {radians} from './traversal.mjs';

export const replayRate=24;
const length=30*replayRate;
const channels=['east','north','up','speed','tilt','turn','roll'];

// Sample the path between physics steps, not browser paints. Never interpolate
// across the instant return to a gate, and never run physics to play it back.
function between(a,b,elapsed){
  if(elapsed>=b.elapsed)return {...b};
  const t=(elapsed-a.elapsed)/(b.elapsed-a.elapsed);
  const frame={...a,elapsed};
  for(const key of channels)frame[key]+=t*(b[key]-a[key]);
  const d=b.heading-a.heading;
  frame.heading+=t*Math.atan2(Math.sin(d),Math.cos(d));
  return frame;
}

export function rideRecorder(start){
  const previous={...start},frames=[{...start}];
  let count=1;
  function sample(current){
    if(current.elapsed===previous.elapsed){
      if(frames[(count-1)%length].elapsed===current.elapsed)frames[(count-1)%length]={...current};
    }else while(count/replayRate<=current.elapsed){
      frames[count%length]=between(previous,current,count/replayRate);
      count++;
    }
    Object.assign(previous,current);
  }
  function pictures(){
    const result=[];
    const tail=previous.elapsed>frames[(count-1)%length].elapsed;
    for(let i=Math.max(0,count-length+Number(tail));i<count;i++)result.push(frames[i%length]);
    if(tail)result.push({...previous});
    return result;
  }
  return {sample,pictures};
}

// A tracking lens looks towards the craft from a moving boom. Lift it
// over ridges, testing the line to the subject rather than just the eye.
export function replayCamera(course,r,angle){
  if(angle==='chase')return chase(course,r);
  const high=angle==='crane',front=angle==='front';
  const yaw=high?Math.PI:r.heading+(front?0:Math.PI/2);
  const distance=high?10:front?6.5:9;
  const x=Math.sin(yaw)*distance,y=Math.cos(yaw)*distance;
  let rise=high?22:front?1.35:2.2;
  for(let i=1;i<=16;i++){
    const t=i/16;
    const h=course.floor(r.east+x*t,r.north+y*t);
    rise=Math.max(rise,(h+.65-r.up)/t);
  }
  return {east:r.east+x,north:r.north+y,up:r.up+rise,heading:(yaw+Math.PI)/radians,
    pitch:-Math.atan2(rise-.22,distance)/radians,lens:high?24:front?25:32};
}

export function replayMarks(frames){
  const result=[];
  for(const [i,r] of frames.entries()){
    const last=frames[i-1];
    if(!i)result.push([i,'Start of replay']);
    else if(r.resets!==last.resets)result.push([i,'Return to gate '+(r.next+1)]);
    else if(r.next!==last.next)result.push([i,r.complete?'Finish':'Gate '+r.next]);
  }
  return result;
}

// One implicit angle until the creator starts a sequence. Each cut is
// inclusive. Frame zero is always defined, even when the clip is trimmed.
export function cameraAt(cuts,index){
  return cuts.findLast(row=>row.at<=index).angle;
}

export function changeAngle(cuts,at,angle){
  const next=cuts.filter(row=>row.at!==at);
  if(angle||!at)next.push({at,angle:angle??cuts[0].angle});
  return next.sort((a,b)=>a.at-b.at);
}

export function suggestAngles(frames,first,last){
  // Prefer what actually happened on screen. Keep a readable beat on
  // each side of the cut. Very short trims work better as one shot.
  const hold=12;
  const cuts=[{at:0,angle:'chase',reason:'Follow the line'}];
  if(last-first+1<hold*2)return cuts;
  let previous=first;
  function add(at,angle,reason){
    if(at-previous<hold||last-at+1<hold||cuts.at(-1).angle===angle)return;
    cuts.push({at,angle,reason});
    previous=at;
  }
  for(let i=first+1;i<=last;i++){
    const before=frames[i-1],now=frames[i];
    if(now.resets!==before.resets)add(i,'chase','Show the return');
    else if(now.wet!==before.wet&&now.wet)add(i,'side','Skim the water');
    else if(now.next!==before.next){
      if(now.next===1)add(i,'side','Pass the first gate');
      if(now.next===4)add(i,'crane','Reveal the halfway turn');
      if(now.next===7)add(i,'front','Face the final approach');
    }
  }
  if(cuts.length===1)add(first+Math.floor((last-first+1)/2),'side','Show the speed');
  return cuts.slice(0,12);
}
