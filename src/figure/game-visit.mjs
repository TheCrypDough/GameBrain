import {advance,start,gesture,movement,islands,edges,targets,radius} from './game-motion.mjs';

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

// Only the saved dialogue graph owns choices. A return can trigger a
// movement response, but a character line is never interpreted as a command.
export function visitState(spec,player,emit=()=>{}){
  const {graph,after}=spec;
  const nodes=new Map(graph.nodes.map(n=>[n.id,n]));
  const guest={...start(),x:-1.5,z:-.38,yaw:1.15};
  const clips=movement(spec.figure);
  player.visiting=true;
  guest.visiting=true;
  const needed=spec.task==='two'?2:spec.task==='one'?1:0;
  const space=spec.gap==='close'?1:spec.gap==='wide'?1.88:stand;
  let row,route=null,returned=false,following=false,conversing=false,seen=false;
  let notice='',reached=0;
  const distance=()=>gap(guest,player);
  const nearEnough=()=>distance()<=near;
  const gone=()=>row?.id==='away'||row?.id==='away-kept';
  const remembered=()=>!!row?.memory;
  const mission=()=>gone()&&remembered()&&reached<needed;
  function set(id){
    notice='';
    const before=remembered();
    if(before){
      if(spec.forget==='interrupt'&&id==='pause-kept'){
        notice='Interruption cleared the promise.';id='pause';
      }else if(spec.forget==='offline'&&id==='offline-kept'){
        notice='Going offline cleared the promise.';id='offline';
      }else if(spec.forget==='once'&&id==='away-kept'&&returned){
        notice='The promise lasted one return.';id='away';
      }
    }
    row=nodes.get(id);
    if(!row)throw Error('Unknown conversation point.');
    conversing=!gone();
    if(!remembered()){
      reached=0;
      returned=false;
    }
    if(!remembered()||gone())following=false;
    if(before&&!remembered())emit('forget');
    if(row.id.startsWith('refusal')){
      react(spec.refusal??'guard');
      emit('refuse');
    }
    if(row.id==='choice')emit('promise');
    if(row.id.startsWith('pause'))emit('interrupt');
    if(row.id.startsWith('offline'))emit('offline');
    player.visitTarget=mission()?beacon(player,guest):null;
  }
  function react(motion){
    guest.motion='still';guest.phase=0;
    if(motion!=='still')gesture(guest,motion);
  }
  function greet(again){
    const kept=again&&remembered();
    returned=!!kept;
    following=kept&&after==='follow';
    react(kept?(following?'greet':after):(spec.hello??'greet'));
    if(!seen)emit('meet');
    if(kept)emit('return');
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
    set(remembered()?'away-kept':'away');
  }
  function action(id){
    if(route&&id!=='cancel')return;
    if(id==='cancel'){route=null;return;}
    if(mission()){
      if(id==='beacon'){route={to:player.visitTarget,collect:true};return;}
      if(id!=='forget')return;
    }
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
      if(gone()&&!mission()){
        const to=destination(player,guest);
        if(to)route={to,leaving:true};
      }
    }
  }
  function options(){
    if(route)return [{id:'cancel',label:'Stop walking'}];
    if(mission())return [{id:'beacon',label:'Walk to beacon'},...row.options.filter(c=>c.id==='forget')];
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
    if(!following&&distance()>away&&row&&!gone())exit();
    if(!seen&&spec.approach==='auto'&&nearEnough()){
      route=null;
      enter();
    }
    if(mission()&&gap(player,player.visitTarget)<.5){
      if(route?.collect)route=null;
      reached++;
      player.visitTarget=mission()?beacon(player,guest):null;
      if(!mission()){notice='Promise kept.';emit('kept');}
    }
    const moving=following&&distance()>space;
    const aim=moving&&waypoint(guest,player);
    const rush=spec.pace!=='walk'&&distance()>2.9;
    advance(guest,clips,aim?aim.x-guest.x:0,aim?aim.z-guest.z:0,rush,dt,player);
    if(!aim)face(guest,player,dt);
    if(conversing&&!dx&&!dz)face(player,guest,dt);
  }
  function status(){
    const text=mission()?`Beacon ${reached+1} of ${needed}`:route?route.leaving?'Walking away':'Approaching':
      following?'Walking together':gone()?'Away':conversing?row.beat:nearEnough()?'In reach':'Across the courtyard';
    const hint=route?'Steer to take over.':mission()?'Reach the gold diamond before returning.':
      gone()?'Come back to hear the reply.':
      !conversing?following?'Move to lead the way.':nearEnough()?'Talk to start the conversation.':'Follow the gold dot or walk over.':
      row.id==='choice'?(needed?'Leave and reach '+(needed===1?'the beacon':'both beacons')+' to keep your promise.':
        'Leave and come back to see what changed.'):
      row.id.startsWith('pause')?'Conversation paused.':'';
    return {text,remembered:remembered(),notice,line:conversing?row.line:'',hint,options:options(),following};
  }
  if(spec.approach==='auto'&&nearEnough())enter();
  return {guest,update,status,action,distance,nearEnough};
}
