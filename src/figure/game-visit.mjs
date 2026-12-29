import {advance,start,gesture,movement,islands,edges,targets,radius} from './game-motion.mjs';
import {conversation} from './conversation.mjs';

const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const near=1.94,away=2.52,stand=1.38;
const point=(x,z)=>({x,z});

// Each straight segment must clear the four planters and, on a beacon
// errand, the partner waiting for the player. Follow and approach routes
// end at the other actor, so only the planters are barriers on those trips.
function clear(a,b,partner){
  const dx=b.x-a.x,dz=b.z-a.z,span=dx*dx+dz*dz||1;
  const misses=(x,z,r)=>{
    const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/span));
    return Math.hypot(a.x+t*dx-x,a.z+t*dz-z)>=r-.000001;
  };
  return (!partner||misses(partner.x,partner.z,.82))&&islands.every(([x,z])=>misses(x,z,radius));
}
function loop(x,z,r){
  return Array.from({length:12},(_,n)=>{
    const a=n*Math.PI/6;
    return point(x+Math.cos(a)*r,z+Math.sin(a)*r);
  }).filter(p=>Math.abs(p.x)<=edges.x&&Math.abs(p.z)<=edges.z);
}
const ring=islands.flatMap(([x,z])=>loop(x,z,1.085));
const links=ring.map(p=>ring.map((q,i)=>p!==q&&clear(p,q)?i:-1).filter(i=>i>=0));

export function waypoint(a,b,partner=null){
  if(clear(a,b,partner))return b;
  const sites=partner?[...ring,...loop(partner.x,partner.z,.94)]:ring;
  const cost=sites.map(p=>clear(p,a,partner)?gap(p,a):Infinity);
  const queue=new Set(sites.keys()),first=sites.slice();
  let best=Infinity,aim;
  while(queue.size){
    let i;
    for(const key of queue)if(cost[key]<best&&(i===undefined||cost[key]<cost[i]))i=key;
    if(i===undefined)break;
    queue.delete(i);
    const p=sites[i],total=cost[i]+gap(p,b);
    if(total<best&&clear(p,b,partner)){best=total;aim=first[i];}
    for(const j of partner?queue:links[i]){
      const length=cost[i]+gap(p,sites[j]);
      if(length<cost[j]&&(!partner||clear(p,sites[j],partner))){
        cost[j]=length;
        first[j]=first[i];
      }
    }
  }
  return aim;
}
function face(actor,other,dt){
  const angle=Math.atan2(other.x-actor.x,other.z-actor.z)-actor.yaw;
  const correction=Math.atan2(Math.sin(angle),Math.cos(angle));
  actor.yaw+=Math.max(-dt*6,Math.min(dt*6,correction));
}
function destination(home,guest){
  const course=Math.atan2(home.z-guest.z,home.x-guest.x);
  for(let i=0;i<=16;i++){
    const angle=course+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/8;
    const goal=point(guest.x+3.24*Math.cos(angle),guest.z+3.24*Math.sin(angle));
    if(Math.abs(goal.x)>edges.x||Math.abs(goal.z)>edges.z||!clear(home,goal))continue;
    const dx=goal.x-home.x,dz=goal.z-home.z;
    if((home.x-guest.x)*dx+(home.z-guest.z)*dz>=0)return goal;
  }
  return null;
}

function beacon(home,guest){
  const spots=targets.map(([x,z])=>point(x,z)).filter(p=>gap(guest,p)>3&&gap(home,p)>3);
  const score=p=>gap(p,home)+(clear(home,p,guest)?0:7);
  return spots.sort((a,b)=>score(a)-score(b))[0];
}

export function visitState(spec,player,emit=()=>{}){
  const {after}=spec;
  const guest={...start(),x:-1.5,z:-.38,yaw:1.15};
  const clips=movement(spec.figure);
  player.visiting=true;
  guest.visiting=true;
  const space=spec.gap==='close'?1:spec.gap==='wide'?1.88:stand;
  let route=null;
  const distance=()=>gap(guest,player);
  const nearEnough=()=>distance()<=near;
  function react(motion){
    guest.motion='still';guest.phase=0;
    if(motion!=='still')gesture(guest,motion);
  }
  const memory=conversation(spec,react,emit,active=>{player.visitTarget=active?beacon(player,guest):null;});
  const {gone,remembered,mission,enter,exit,needed}=memory;
  function action(id){
    if(route&&id!=='cancel')return;
    if(id==='cancel'){route=null;return;}
    if(mission()){
      if(id==='beacon'){route={to:player.visitTarget,collect:true};return;}
      if(id!=='forget')return;
    }
    if(id==='wait'&&memory.following){
      memory.wait();
      if(!nearEnough())exit();
      return;
    }
    if(id==='join'&&memory.returned&&after==='follow'&&nearEnough()&&!gone()){memory.join();return;}
    if(id==='talk'&&!memory.conversing&&!gone()){
      if(nearEnough()){
        if(!memory.row)enter();
        else memory.show();
      }else route={to:guest};
      return;
    }
    const choice=memory.row?.options.find(c=>c.id===id);
    if(!choice||!gone()&&!memory.conversing)return;
    if(gone()){
      if(nearEnough())enter(choice.to);
      else route={to:guest,id:choice.to};
    }else{
      enter(choice.to);
      if(gone()&&!mission()){
        const to=destination(player,guest);
        if(to)route={to,leaving:true};
      }
    }
  }
  function options(){
    if(route)return [{id:'cancel',label:'Stop walking'}];
    if(mission())return [{id:'beacon',label:'Walk to beacon'},...memory.row.options.filter(c=>c.id==='forget')];
    if(gone())return memory.row.options;
    const replies=memory.conversing?[...memory.row.options]:[{id:'talk',label:nearEnough()?(memory.seen?'Talk again':'Talk'):'Walk over'}];
    if(memory.following)replies.push({id:'wait',label:'Wait here'});
    else if(memory.returned&&nearEnough()&&after==='follow')replies.push({id:'join',label:'Walk with me'});
    return replies;
  }
  function update(dx,dz,run,dt,pace){
    if(dx||dz){
      route=null;
      if(memory.following&&memory.conversing)memory.hide();
    }
    if(route){
      const aim=waypoint(player,route.to,route.collect?guest:null);
      if(!aim)route=null;
      else {dx=aim.x-player.x;dz=aim.z-player.z;}
    }
    advance(player,pace,dx,dz,run,dt,guest);
    if(route&&player.blocked)route=null;
    if(route&&!route.collect){
      if(route.leaving){
        if(distance()>away+.16||gap(player,route.to)<.20)route=null;
      }else if(distance()<=stand){
        const next=route.id;route=null;enter(next);
      }
    }
    if(!memory.following&&distance()>away&&memory.row&&!gone())exit();
    if(!memory.seen&&spec.approach==='auto'&&nearEnough()){
      route=null;
      enter();
    }
    if(mission()&&gap(player,player.visitTarget)<.5){
      if(route?.collect)route=null;
      memory.collect();
    }
    const moving=memory.following&&distance()>space;
    const aim=moving&&waypoint(guest,player);
    const rush=spec.pace!=='walk'&&distance()>2.9;
    advance(guest,clips,aim?aim.x-guest.x:0,aim?aim.z-guest.z:0,rush,dt,player);
    if(!aim)face(guest,player,dt);
    if(memory.conversing&&!dx&&!dz)face(player,guest,dt);
  }
  function status(){
    const text=mission()?`Beacon ${memory.reached+1} of ${needed}`:route?route.leaving?'Walking away':'Approaching':
      memory.following?'Walking together':gone()?'Away':memory.conversing?memory.row.beat:nearEnough()?'In reach':'Across the courtyard';
    const hint=route?'Steer to take over.':mission()?'Reach the gold diamond before returning.':
      gone()?'Come back to hear the reply.':
      !memory.conversing?memory.following?'Move to lead the way.':nearEnough()?'Talk to start the conversation.':'Follow the gold dot or walk over.':
      memory.row.id==='choice'?(needed?'Leave and reach '+(needed===1?'the beacon':'both beacons')+' to keep your promise.':
        'Leave and come back to see what changed.'):
      memory.row.id.startsWith('pause')?'Conversation paused.':'';
    return {text,remembered:remembered(),notice:memory.notice,line:memory.conversing?memory.row.line:'',hint,options:options(),following:memory.following};
  }
  if(spec.approach==='auto'&&nearEnough())enter();
  return {guest,update,status,action,distance,nearEnough};
}
