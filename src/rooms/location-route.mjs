import {connect} from './flights.mjs';
import {travel,ride,landing,distance} from './stair-walk.mjs';

export const fps=24,limit=fps*20,pace=2.45/fps;
export const clampHeading=h=>((h%360)+360)%360;
export const turn=(a,b)=>clampHeading(b-a+180)-180;
const invalid=()=>Error('Choose a route from a saved landing with valid camera and movement controls.');

// Save player inputs. The Studio host reconstructs every step from a
// known landing. Neither a client position nor a claimed result is trusted.
export function cue(pose,motion){
  return [Math.round(clampHeading(pose.heading)*10)%3600,Math.round(pose.pitch*10),
    Math.round(motion.forward*1000/pace),Math.round(motion.right*1000/pace)];
}
export function advance(stage,pose,input){
  if(!Array.isArray(input)||input.length!==4||!input.every(Number.isInteger))throw invalid();
  const [h,p,f,r]=input;
  if(h<0||h>=3600||Math.abs(p)>850||Math.hypot(f,r)>1001)throw invalid();
  return travel(stage,{...pose,heading:h/10,pitch:p/10},f*pace/1000,r*pace/1000);
}

export function route(stage,fields){
  const {flight,down,light,lens,input}=fields??{};
  const leg=stage.flights[flight];
  if(!Number.isInteger(flight)||!leg||typeof down!=='boolean'||!['afternoon','sunset','blue'].includes(light)||
      ![65,81,96].includes(lens)||input!==null&&(!Array.isArray(input)||input.length<1||input.length>=limit))throw invalid();
  const frames=[];
  if(input===null){
    const total=Math.round(distance(leg)*.73*fps);
    for(let i=0;i<total;i++)frames.push({...ride(stage,flight,down,i/(total-1)),fov:lens});
  }else{
    frames.push({...landing(stage,flight,down),fov:lens});
    for(const step of input)frames.push(advance(stage,frames.at(-1),step));
  }
  return {fields:{flight,down,light,lens,input},frames};
}

// Never send plan IDs, source notes, old camera marks or the location title
// to the portable player. These tokens only identify array positions.
export function portableLocation(stage,originals){
  const levels=stage.layers.map((_,i)=>String(i+1).padStart(36,'0'));
  const plans=originals.map(({walls,floors,props})=>({
    start:{east:0,north:0,heading:0,pitch:0},stops:[],walls,floors,props
  }));
  return {spec:{name:'Location',levels,stairs:stage.saved.stairs},plans};
}
export const separation=(a,b)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
export function trail(frames){
  const marks=[];
  let last=frames[0];
  for(const at of frames.slice(1,-1)){
    if(separation(last,at)<1.55)continue;
    last=at;marks.push(at);
  }
  if(!marks.length&&separation(frames[0],frames.at(-1))<1.3)return [];
  if(marks.length&&separation(last,frames.at(-1))<.9)marks.pop();
  marks.push(frames.at(-1));
  return marks;
}

export function target(pose,goal,final){
  const range=separation(pose,goal),near=range<.78&&goal.level===pose.level;
  const bearing=Math.atan2(goal.east-pose.east,goal.north-pose.north)*180/Math.PI;
  const yaw=turn(pose.heading,near&&final?goal.heading:bearing);
  const pitch=goal.pitch-pose.pitch;
  const facing=Math.abs(yaw)<=12&&Math.abs(pitch)<=10;
  return {near,facing,yaw,pitch,range,complete:near&&(!final||facing)};
}

export function fromDrawings({spec,plans}){
  return connect(spec,new Map(spec.levels.map((id,i)=>[id,plans[i]])));
}
