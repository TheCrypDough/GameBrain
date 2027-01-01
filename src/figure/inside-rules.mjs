import {fps,stageTime} from './stage.mjs';
import {actionFor,discovery} from './stage-dressing.mjs';
import {spots,walkMap,steerOnFloor,stepOnFloor,facingMark} from './stage-floor.mjs';
import {timing} from './recipe.mjs';
import {meetPartner,readTalk,steerTo} from './inside-talk.mjs';

export const reactions={greet:'Wave',guard:'Guard',jump:'Jump'};
export const sides=['left','right'];
export const fixedMotion=avatar=>!!avatar&&!avatar.controls;
export {spots};
export const radius=.49;
const angle=d=>Math.atan2(Math.sin(d),Math.cos(d));
const clamp=(n,max)=>Math.max(-max,Math.min(max,n));

export function playSections(plan,clock=stageTime(plan)){
  const groups=[];
  for(const {index,start,end} of clock.shots){
    const section=plan.shots[index].section;
    const prior=groups.at(-1);
    if(section&&prior?.section===section){prior.last=index;prior.end=end;}
    else groups.push({section,first:index,last:index,start,end});
  }
  return groups;
}

export function firstPlay(plan){
  const [opening,left,right]=playSections(plan);
  const lane=(label,gesture,reply,next)=>({label,gesture,reply,first:next?.first??-1,last:next?.last??-1});
  const result=(side,fallback)=>discovery[plan.dressing?.find(o=>o.role===side)?.kind]??fallback;
  const label=(side,fallback)=>{
    const item=plan.dressing?.find(o=>o.role===side);
    if(!item)return fallback;
    const suffix=plan.dressing.some(o=>o!==item&&o.kind===item.kind&&sides.includes(o.role))?' · '+side:'';
    return actionFor[item.kind]+suffix;
  };
  return {name:'Two ways forward',question:'What will you do?',slot:'a',at:opening.end-1,
    left:lane(label('left','Signal a friend'),'greet',result('left','A familiar face turns toward you.'),left),
    right:lane(label('right','Stand your ground'),'guard',result('right','You hold the line.'),right)};
}

export function readPlay(value,plan,pair){
  return direction(value,plan,pair,false);
}

// Same cast, shot, type and length constraints as a playable cut. A writer
// may leave words blank or give both actions a temporary identical name.
export function readRehearsal(value,plan,pair){
  return direction(value,plan,pair,true);
}

function direction(value,plan,pair,draft){
  const {frames,shots}=stageTime(plan);
  const check=(ok,why)=>{if(!ok)throw new Error(why);};
  const exact=(row,keys)=>check(row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length===keys.length&&
    keys.every(k=>Object.hasOwn(row,k)),'Check this playable scene file.');
  function text(raw,name,limit){
    check(typeof raw==='string'&&(draft||raw.trim())&&raw.length<=limit&&raw.isWellFormed()&&!/\p{Cc}/u.test(raw),
      'Use 1–'+limit+' characters on one line for '+name+'.');
    return raw.trim();
  }
  const speaking=!!value&&Object.hasOwn(value,'talk');
  exact(value,['name','question','slot','at',...sides,...(speaking?['talk']:[])]);
  const {slot,at}=value;
  check(slot==='a'||slot==='b'&&pair,'Choose an actor in this scene.');
  check(Number.isInteger(at)&&at>=0&&at<frames,'Choose a frame in this scene.');
  const result={name:text(value.name,'the title',80),question:text(value.question,'the choice',100),slot,at};
  for(const side of sides){
    const route=value[side];
    exact(route,['label','reply','gesture','first','last']);
    const {gesture,first,last}=route;
    check(typeof gesture==='string'&&Object.hasOwn(reactions,gesture),'Choose a reaction for the '+side+' mark.');
    check(Number.isInteger(first)&&Number.isInteger(last)&&
      (first===-1&&last===-1||first>=0&&first<=last&&last<shots.length),'Choose an ordered range of shots for the '+side+' mark.');
    result[side]={label:text(route.label,'the '+side+' action',60),reply:text(route.reply,'the '+side+' result',200),
      gesture,first,last};
  }
  check(draft||result.left.label.toLowerCase()!==result.right.label.toLowerCase(),'Give each choice a different name.');
  if(speaking)result.talk=readTalk(value.talk,pair,exact,text);
  return result;
}

export function clockFor(choice,clock){
  return choice.first<0?null:{start:clock.shots[choice.first].start,end:clock.shots[choice.last].end};
}

export function startWalk(play,figures,plan){
  const index=play.slot==='b'?1:0;
  const figure=figures[index];
  const x=figures.length>1?(index?1:-1)*plan.gap/200:0;
  // Advance animation by distance, so a short performer takes more steps
  // to cross the set. Keep turns and dynamics independent of display rate.
  const controls=plan[play.slot].avatar?.controls;
  const walk=controls?.walk??timing({...figure,motion:'walk'}),still=controls?.still??timing({...figure,motion:'still'});
  const other=index?'a':'b';
  const chat=play.talk?meetPartner(play.talk,other,figures[1-index],-x,!!plan[other].avatar,plan[other].avatar?.controls):null;
  const floor=walkMap(plan.dressing,figures.length>1,plan.gap,play.slot);
  const marks=floor?sides.map(k=>floor.routes[k].to):spots;
  return {x,z:0,floor,marks,partner:figures.length>1?-x:null,chat,slot:play.slot,side:null,aim:null,chosen:null,
    time:0,phase:0,yaw:0,motion:'still',elapsed:0,done:false,figure,pace:Math.max(1.12,Math.min(3.1,walk.stride/walk.seconds)),
    stride:walk.stride,rest:still.seconds,controls,avatar:!!plan[play.slot].avatar};
}

export function confirmMark(walk,play){
  if(!walk.side||walk.chosen||walk.aim||walk.chat?.visit.conversing||walk.chat?.locked(walk.side))return false;
  walk.chosen=walk.side;
  walk.aim=null;
  walk.motion=play[walk.side].gesture;
  walk.phase=0;
  walk.duration=walk.controls?.[walk.motion].seconds??timing({...walk.figure,motion:walk.motion}).seconds;
  return true;
}

// Tap a labeled mark for an assisted walk, or steer freely. The assisted
// path steps downstage before crossing to avoid walking through a co-star.
export function walkStep(walk,x,z,seconds){
  let budget=Math.min(.12,seconds);
  while(budget>0&&!walk.done){
    const dt=Math.min(budget,1/90);
    budget-=dt;walk.time+=dt;
    walk.chat?.tick(walk,dt);
    if(walk.chosen){
      walk.yaw=angle(walk.yaw+clamp(angle(facingMark(walk,walk.chosen)-walk.yaw),dt*8));
      walk.elapsed+=dt;
      walk.phase=Math.min(1,walk.elapsed/walk.duration);
      if(walk.phase>=1)walk.done=true;
      continue;
    }
    const talking=walk.chat?.visit.conversing;
    let dx=talking?0:x,dz=talking?0:z;
    if(dx||dz)walk.aim=null;
    if(walk.aim){
      const visiting=walk.aim==='talk';
      const [gx,gz]=walk.floor?walk.floor.routes[walk.aim].to:
        visiting?[walk.partner-Math.sign(walk.partner),1.02]:spots[sides.indexOf(walk.aim)];
      [dx,dz]=walk.floor?steerOnFloor(walk):steerTo(walk,gx,gz);
      if(Math.hypot(gx-walk.x,gz-walk.z)<.035){
        walk.aim=null;dx=dz=0;
        if(visiting)walk.chat.begin();
      }
    }
    const startX=walk.x,startZ=walk.z;
    const length=Math.hypot(dx,dz);
    if(length){
      const step=walk.aim?Math.min(length,dt*walk.pace):dt*walk.pace*Math.min(1,length);
      if(walk.floor)stepOnFloor(walk,dx*step/length,dz*step/length);
      else{
        walk.x=clamp(walk.x+dx*step/length,2.78);
        walk.z=clamp(walk.z+dz*step/length,1.66);
      }
      if(!walk.floor&&walk.partner!==null){
        const gap=Math.hypot(walk.x-walk.partner,walk.z);
        if(gap<.76&&gap>0){
          walk.x=walk.partner+(walk.x-walk.partner)*.76/gap;
          walk.z*=.76/gap;
        }
      }
    }
    const moved=Math.hypot(walk.x-startX,walk.z-startZ);
    const motion=moved>1e-7?'walk':'still';
    const yaw=motion==='walk'?Math.atan2(walk.x-startX,walk.z-startZ):
      walk.chat?.visit.conversing?Math.atan2(walk.partner-walk.x,-walk.z):facingMark(walk,walk.side);
    walk.yaw=angle(walk.yaw+clamp(angle(yaw-walk.yaw),dt*12));
    if(walk.motion!==motion)walk.phase=0;
    walk.motion=motion;
    walk.phase=(walk.phase+(motion==='walk'?moved/walk.stride:dt/walk.rest))%1;
    walk.side=sides.find((_,i)=>Math.hypot(walk.x-walk.marks[i][0],walk.z-walk.marks[i][1])<=radius)??null;
  }
  return walk;
}

export function displayClock(frame){
  return Math.floor(frame/fps)+'s '+String(frame%fps).padStart(2,'0')+'f';
}
