import {bearing,clamp,distance,radians} from './traversal.mjs';

// Find a place in front of the player which is open, level and preferably
// dry. Keep the line to the next stop clear in both camera views.
export function waitingPlace(site,player){
  let best,score=Infinity;
  for(const angle of [20,-20,11,-11,0,46,-46,90,-90,160]){
    const a=(player.heading+angle)*radians;
    for(const d of [2.4,1.8,1.32]){
      const east=player.east+Math.sin(a)*d,north=player.north+Math.cos(a)*d;
      const z=site.ground(east,north);
      if(!site.clear(east,north,.56))continue;
      const cost=Math.abs(z-site.start.z)+(z<site.water-.42?4:0)+Math.abs(angle-20)/75+(2.4-d)*.22;
      if(cost<score){
        score=cost;
        best={east,north,up:Math.max(z+1.68,site.water+1.1),flying:false,swimming:z<site.water-.88};
      }
    }
  }
  // Survey reserves at least two clear metres at Start.
  return {...best,heading:bearing(best,player)};
}

const point=({east,north,up,flying,swimming})=>({east,north,up,flying,swimming});
const span=(a,b)=>a.flying||b.flying?Math.hypot(distance(a,b),a.up-b.up):distance(a,b);

// Retrace the leader's path round trees, including takeoff and landing.
// A slow companion can fall behind. Bound the trail without fast-forwarding
// them across an obstacle or teleporting them back into a conversation.
export function escort(guest,site,spec){
  const gap=spec.gap==='wide'?2.85:spec.gap==='close'?1.1:1.95;
  const path=[];
  let left=0;
  return {
    clear(){path.length=0;left=0;},
    step(player,dt){
      const end=path.at(-1);
      if(!end||span(end,player)>.18||end.flying!==player.flying||end.swimming!==player.swimming){
        if(path.length>=4096)return false;
        left+=span(end??guest,player);
        path.push(point(player));
      }
      let seconds=clamp(dt,0,.2);
      const margin=guest.flying&&!player.flying?0:gap;
      while(seconds>0&&left>margin&&path.length){
        const target=path[0],d=span(guest,target),air=guest.flying||target.flying;
        if(d<1e-6){left-=d;Object.assign(guest,path.shift());continue;}
        const fast=spec.pace!=='walk'&&left>gap+1;
        const speed=air?(fast?54:26):guest.swimming?(fast?6:3.6):fast?6.2:1.94;
        const travelled=Math.min(seconds*speed,left-margin,d);
        if(travelled<=1e-8)break;
        if(distance(guest,target)>.001)guest.heading=bearing(guest,target);
        if(travelled>=d)Object.assign(guest,path.shift());
        else{
          for(const key of ['east','north','up'])guest[key]+=(target[key]-guest[key])*travelled/d;
          guest.flying=air;
          if(!air)guest.swimming=site.ground(guest.east,guest.north)<site.water-.88;
        }
        left-=travelled;
        seconds-=travelled/speed;
      }
      return true;
    }
  };
}
