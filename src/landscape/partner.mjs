import {conversation} from '../figure/conversation.mjs';
import {escort,waitingPlace} from './escort.mjs';
import {bearing,distance,radians,radius} from './traversal.mjs';
import {advanceStride,strideState} from './stride.mjs';

// The landscape and the rehearsal use the same saved dialogue, interruption,
// refusal and return rules. Here a beacon is one of the actual gold stops.
// The route can already be complete, so count visits since making the promise.
export function partner(spec,player,site,emit){
  const guest=waitingPlace(site,player);
  const step=strideState(guest);
  const trail=escort(guest,site,spec);
  let tired=false,framing=true,shot;
  function react(motion){
    step.age=0;step.pose=motion;
  }
  const memory=conversation(spec,react,emit);
  const {mission,gone,remembered,enter,exit}=memory;
  const target=()=>mission()?site.route[memory.reached]:null;
  const gap=()=>distance(player,guest);
  const inReach=()=>!player.flying&&!guest.flying&&gap()<=3.6;
  const face=()=>{if(gap()>.001)step.face=bearing(guest,player);};
  function update(dt,moved){
    if(moved)framing=false;
    if(!memory.seen&&spec.approach==='auto'&&inReach())enter();
    if(mission()&&distance(player,target())<=radius)memory.collect();
    const before={...guest};
    if(!memory.following)trail.clear();
    else{
      if(moved)memory.hide();
      if(!trail.step(player,dt)){
        tired=true;
        memory.wait();
        exit();
      }
    }
    if(!memory.following&&!inReach()&&memory.row&&!gone())exit();
    if(!inReach()&&memory.conversing)memory.hide();
    const speed=distance(guest,before);
    if(speed>.0001){
      shot=null;
      advanceStride(step,guest,before,dt,{forward:1,boost:speed>dt*3});
    }else{
      if(step.pose==='walk'||step.pose==='run'||step.age>2.5)step.pose='still';
      step.age+=dt;
      face();
    }
  }
  function options(){
    const replies=[];
    const add=(id,label)=>replies.push({id,label});
    if(mission()){
      add('guide','Face beacon');
      add('abandon','Give up promise');
    }else if(inReach()){
      if(gone()||memory.conversing)replies.push(...memory.row.options);
      else add('talk',memory.seen?'Talk again':'Talk');
    }else add('guide','Face partner');
    if(memory.following)add('wait','Wait here');
    else if(memory.returned&&!gone()&&spec.after==='follow'&&inReach())add('join','Walk with me');
    return replies;
  }
  function act(id){
    const action=options().find(row=>row.id===id);
    if(!action)return;
    if(id==='guide')return target()??guest;
    if(id==='wait'){
      memory.wait();
      if(!inReach())exit();
    }else if(id==='join')memory.join();
    else if(id==='talk'){
      tired=false;
      if(!memory.row)enter();
      else memory.show();
    }else if(id==='abandon'){
      // Clear the promise without speaking to a distant character.
      memory.abandon();
    }else if(action.to){
      tired=false;
      enter(action.to);
    }
    face();
    if(memory.conversing){framing=true;shot=null;}
  }
  function frame(lead){
    if(!framing||!memory.conversing)return;
    return shot??=twoShot(player,guest,site,lead);
  }
  function status(){
    const marker=target()??guest;
    const metres=Math.round(distance(player,marker));
    const beat=mission()?`Beacon ${memory.reached+1} of ${memory.needed} · ${marker.name}`:
      memory.conversing?memory.row.beat:memory.following?'Walking together':
        player.flying?'Land nearby to talk':!inReach()?'Meet at the pink marker':gone()?'Back in reach':'Ready to talk';
    const line=memory.conversing?memory.row.line:'';
    const hint=tired?'Your partner stopped to wait.':
      memory.conversing&&memory.row.id==='choice'?(memory.needed?'Leave, reach the gold stops and return.':'Leave and come back for a different reply.'):
      mission()?'Reach the gold beacon, then return to your partner.':
      memory.following?'Move to lead the way.':
      !inReach()?'Follow the pink marker. Land within three metres.':
      memory.conversing&&!line?'Choose how to continue.':'';
    return {name:spec.graph.name,line,beat,hint,notice:memory.notice,options:options(),
      kept:remembered(),metres,following:memory.following};
  }
  face();
  update(0,false);
  return {update,act,status,guest,target,frame,release(){framing=false;},subject:{player:guest,step,site}};
}

// Frame both performers from the open side of their line. Switching views
// or moving takes back the camera without changing the travel heading.
export function twoShot(player,guest,site,lead){
  const line=bearing(player,guest),span=distance(player,guest);
  const focus=lead?{east:(player.east+guest.east)/2,north:(player.north+guest.north)/2}:guest;
  const feet=p=>p.swimming?site.water:site.ground(p.east,p.north);
  const low=feet(guest),high=lead?feet(player):low;
  const aim=(low+high)*.5+(lead?1:1.33);
  const reach=lead?3.45+Math.abs(high-low)+Math.max(0,span-2.6)*.5:1.96;
  let best,cost=Infinity;
  for(const side of (lead?[72,-72,103,-103,52,-52]:[0,25,-25,52,-52])){
    const heading=line+side,angle=heading*radians;
    const east=focus.east-Math.sin(angle)*reach,north=focus.north-Math.cos(angle)*reach;
    let up=Math.max(aim+.34,site.ground(east,north)+.55,site.water+.55);
    let score=0;
    for(const to of (lead?[guest,player]:[guest])){
      for(let j=0;j<10;j++){
        const t=j/10,x=east*(1-t)+to.east*t,y=north*(1-t)+to.north*t;
        const obstacle=Math.max(site.ground(x,y),site.water)+.23;
        up=Math.max(up,(obstacle-(feet(to)+.68)*t)/(1-t));
        if(!site.clear(x,y,.38))score++;
      }
    }
    score+=up-aim;
    if(score<cost){
      cost=score;
      best={east,north,up,heading,pitch:Math.atan2(aim-up,reach)/radians,lens:lead?25:30};
    }
    if(score<.45)break;
  }
  return best;
}
