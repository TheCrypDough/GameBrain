import {advance,start,gesture,movement,islands,edges,radius} from './game-motion.mjs';

const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const near=1.94,away=2.52,stand=1.38;
const point=(x,z)=>({x,z});

// A direct walk when possible, or a detour around one of the four planters.
// Every edge must fit the same collision discs as the movement controller.
function clear(a,b){
  const dx=b.x-a.x,dz=b.z-a.z;
  for(const [x,z] of islands){
    const f=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
    if(Math.hypot(a.x+f*dx-x,a.z+f*dz-z)<radius-.00001)return false;
  }
  return true;
}
const ring=islands.flatMap(([x,z])=>Array.from({length:12},(_,n)=>{
  const a=n*Math.PI/6;
  return point(x+Math.cos(a)*1.085,z+Math.sin(a)*1.085);
})).filter(p=>Math.abs(p.x)<=edges.x&&Math.abs(p.z)<=edges.z);
const paths=ring.map(p=>ring.map((q,i)=>p!==q&&clear(p,q)?i:-1).filter(i=>i>=0));

export function waypoint(a,b){
  if(clear(a,b))return b;
  const cost=ring.map(p=>clear(p,a)?gap(p,a):Infinity);
  const queue=new Set(ring.keys()),first=ring.slice();
  let best=Infinity,aim;
  while(queue.size){
    let i;
    for(const key of queue)if(cost[key]<best&&(i===undefined||cost[key]<cost[i]))i=key;
    if(i===undefined)break;
    queue.delete(i);
    const p=ring[i],total=cost[i]+gap(p,b);
    if(total<best&&clear(p,b)){best=total;aim=first[i];}
    for(const j of paths[i]){
      const length=cost[i]+gap(p,ring[j]);
      if(length<cost[j]){cost[j]=length;first[j]=first[i];}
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

// Only the saved dialogue graph owns choices. A return can trigger a
// movement response, but a character line is never interpreted as a command.
export function visitState(spec,player){
  const {graph,after}=spec;
  const nodes=new Map(graph.nodes.map(n=>[n.id,n]));
  const guest={...start(),x:-1.5,z:-.38,yaw:1.15};
  const clips=movement(spec.figure);
  player.visiting=true;
  guest.visiting=true;
  let row,route=null,returned=false,following=false,conversing=false,seen=false;
  const distance=()=>gap(guest,player);
  const nearEnough=()=>distance()<=near;
  const gone=()=>row?.id==='away'||row?.id==='away-kept';
  const remembered=()=>!!row?.memory;
  function set(id){
    row=nodes.get(id);
    if(!row)throw Error('Unknown conversation point.');
    conversing=!gone();
    if(gone())following=false;
    if(row.id.startsWith('refusal'))gesture(guest,'guard');
  }
  function greet(again){
    const kept=again&&remembered();
    returned=!!kept;
    following=kept&&after==='follow';
    guest.motion='still';
    gesture(guest,kept&&!following?after:'greet');
    seen=true;
  }
  function enter(id){
    if(!id){set(graph.start);greet(false);return;}
    const incoming=gone();
    set(id);
    if(incoming)greet(row.id==='talk-kept');
    else if(id==='talk-kept'&&!returned)greet(true);
  }
  function exit(){
    const destinationId=remembered()?'away-kept':'away';
    set(destinationId);
  }
  function action(id){
    if(route&&id!=='cancel')return;
    if(id==='cancel'){route=null;return;}
    if(id==='wait'&&following){
      following=false;
      if(!nearEnough())exit();
      return;
    }
    if(id==='join'&&returned&&after==='follow'&&nearEnough()&&!gone()){following=true;return;}
    if(id==='talk'&&!conversing&&!gone()){
      if(nearEnough()){
        if(!row)enter();
        else conversing=true;
      }else route={to:guest};
      return;
    }
    const choice=row?.options.find(c=>c.id===id);
    if(!choice||!gone()&&!conversing)return;
    if(gone()){
      if(nearEnough())enter(choice.to);
      else route={to:guest,id:choice.to};
    }else{
      enter(choice.to);
      if(gone()){
        const to=destination(player,guest);
        if(to)route={to,leaving:true};
      }
    }
  }
  function options(){
    if(route)return [{id:'cancel',label:'Stop walking'}];
    if(gone())return row.options;
    const replies=conversing?[...row.options]:[{id:'talk',label:nearEnough()?(seen?'Talk again':'Talk'):'Walk over'}];
    if(following)replies.push({id:'wait',label:'Wait here'});
    else if(returned&&nearEnough()&&after==='follow')replies.push({id:'join',label:'Walk with me'});
    return replies;
  }
  function update(dx,dz,run,dt,pace){
    if(dx||dz){
      route=null;
      if(following&&conversing)conversing=false;
    }
    if(route){
      const aim=waypoint(player,route.to);
      if(!aim)route=null;
      else {dx=aim.x-player.x;dz=aim.z-player.z;}
    }
    advance(player,pace,dx,dz,run,dt,guest);
    if(route&&player.blocked)route=null;
    if(route){
      if(route.leaving){
        if(distance()>away+.16||gap(player,route.to)<.20)route=null;
      }else if(distance()<=stand){
        const next=route.id;route=null;enter(next);
      }
    }
    if(!following&&distance()>away&&row&&!gone()){
      exit();
    }
    const moving=following&&distance()>stand;
    const aim=moving&&waypoint(guest,player);
    advance(guest,clips,aim?aim.x-guest.x:0,aim?aim.z-guest.z:0,distance()>2.9,dt,player);
    if(!aim)face(guest,player,dt);
    if(conversing&&!dx&&!dz)face(player,guest,dt);
  }
  function status(){
    const text=route?route.leaving?'Walking away':'Approaching':
      following?'Walking together':gone()?'Away':conversing?row.beat:nearEnough()?'In reach':'Across the courtyard';
    const hint=route?'Steer to take over.':gone()?'Come back to hear the reply.':
      !conversing?following?'Move to lead the way.':nearEnough()?'Talk to start the conversation.':'Follow the gold dot or walk over.':
      row.id==='choice'?'Leave and come back to see what changed.':
      row.id.startsWith('pause')?'Conversation paused.':'';
    return {text,remembered:remembered(),line:conversing?row.line:'',hint,options:options(),following};
  }
  return {guest,update,status,action,distance,nearEnough};
}
