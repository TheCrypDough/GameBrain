import {walkingPath} from '../rooms/navigation.mjs';
import {floor,deck,pathHit,liftsAt} from './foot.mjs';
import {changing,levelLabel,levelOf} from './storeys.mjs';
import {preview} from './plan.mjs';

const blocked=(world,images)=>images.some(p=>Math.max(Math.abs(p.east),Math.abs(p.north))>500)||
  pathHit(world,images)!==null;

// Every goal is a pose from the same camera path used by the film. Measure
// ground travel and aim. Height and lens belong to the camera, not the player.
export function course(plan){
  const world=floor(plan),path=preview(plan);
  const goals=path.stops.map(n=>path.images[n]);
  if(blocked(world,path.images))
    throw Error('The route hits a player wall or leaves the 500 m walking area. Edit a copy and move the camera marks.');
  return {path,world,goals};
}

const degrees=radians=>radians*180/Math.PI;
const shortest=d=>((d%360)+540)%360-180;
export function guidance(world,p,target){
  const x=target.east-p.east,z=target.north-p.north;
  const distance=Math.hypot(x,z);
  const different=changing(p,target);
  const link=different?liftsAt(world,p).find(({to})=>!changing(to,target)&&Math.hypot(to.east-target.east,to.north-target.north)<.002):null;
  const near=!p.riding&&!different&&distance<=.45&&!walkingPath(deck(world,p),[p,target]);
  const turn=shortest((near?target.heading:degrees(Math.atan2(x,z)))-p.heading);
  const tilt=target.pitch-p.pitch;
  const ready=near&&Math.abs(turn)<=9&&Math.abs(tilt)<=9;
  const look=Math.abs(turn)<=9?'':(turn<0?'Left ':'Right ')+Math.round(Math.abs(turn))+'°';
  const pitch=Math.abs(tilt)<=9?'':(tilt<0?'Down ':'Up ')+Math.round(Math.abs(tilt))+'°';
  const hint=link?'Take lift to '+levelLabel(levelOf(target)):ready?'View matched':near?[look,pitch].filter(Boolean).join(' · '):
    (look||'Straight ahead')+' · '+distance.toFixed(1)+' m';
  return {distance,near,ready,turn,tilt,hint,...(link&&{link})};
}

// Interpolate just the player's offset at each mark. A heading that crosses
// north (or a director's half turn) must not reverse the original camera move.
// Keep the approved height, lens and timing, including the exact last frame.
export function playerTake({path,world,goals},captures){
  const delta=goals.map((p,i)=>{
    const q=captures[i];
    if(!q||!guidance(world,q,p).ready)throw Error('Match each view before replaying your take.');
    // Both ends share a shaft even if a player stood beside the mark.
    const lift=changing(p,goals[i-1])||changing(p,goals[i+1]);
    return {east:lift?0:q.east-p.east,north:lift?0:q.north-p.north,heading:shortest(q.heading-p.heading),pitch:q.pitch-p.pitch};
  });
  const images=path.images.map((p,f)=>{
    const a=path.stops[p.leg],b=path.stops[p.leg+1],t=(f-a)/(b-a);
    const ease=t*t*(3-2*t);
    const shift=key=>p[key]+(1-ease)*delta[p.leg][key]+ease*delta[p.leg+1][key];
    return {...p,east:shift('east'),north:shift('north'),heading:(shift('heading')+360)%360,
      pitch:Math.max(-89,Math.min(89,shift('pitch')))};
  });
  // Two valid views can still cut across a corner between them. In that
  // case use only the new angles, so every frame still allows walking.
  const anglesOnly=blocked(world,images);
  if(anglesOnly)images.forEach((p,f)=>{
    p.east=path.images[f].east;
    p.north=path.images[f].north;
  });
  return {images,stops:path.stops,anglesOnly};
}
