import {layout,empty,addRoom,addOpening,addProp} from './plan.mjs';
import {degree,range,plus,minus,bearing,local,projection,rotate,contains} from './geometry.mjs';
import {inspection,walk,compile,body,radius} from './navigation.mjs';

const epsilon=1e-6;
const angle=a=>((a%360)+540)%360-180;
const sideOf=(w,pt)=>projection(w,pt)[1];
const other=(plan,w,c,s)=>plan.floors.some(f=>contains(f.points,...local(w,c,.5*s)));

export function doors(plan){
  const choices=[];
  for(const wall of plan.walls)for(const o of wall.openings){
    if(o.kind!=='door')continue;
    const plus=other(plan,wall,o.center,1),minus=other(plan,wall,o.center,-1);
    const side=plus!==minus?(plus?1:-1):sideOf(wall,[plan.start.east,plan.start.north])<0?-1:1;
    choices.push({wall,id:o.id,width:o.width,height:o.height,at:o.center,center:local(wall,o.center),
      angle:bearing(wall.a,wall.b),side});
  }
  return choices;
}
export const bringPoint=(frame,p)=>plus(frame.to,rotate(minus(p,frame.from),frame.turn));

function clipFloor(f,height){
  const pos=[],points=f.points;
  // Leave disconnected polygons for a deliberate edit in the source plan.
  let crossings=0;
  const add=p=>{if(!pos.length||range(pos.at(-1),p)>epsilon)pos.push(p);};
  for(let i=0;i<points.length;i++){
    const a=points.at(i-1),b=points[i],u=height(a),v=height(b);
    if((u>=0)!==(v>=0)){
      add(plus(a,minus(b,a).map(r=>r*u/(u-v))));
      crossings++;
    }
    if(v>=0)add(b);
  }
  if(pos.length>1&&range(pos.at(-1),pos[0])<epsilon)pos.pop();
  if(crossings>2)throw Error('Split the floor into simpler shapes before connecting rooms.');
  return {...f,points:pos};
}

function piece(w,lo,hi){
  if(hi-lo<.25-epsilon)throw Error('Move a wall end at least 25 cm from the join or align the ends.');
  const openings=[];
  for(const item of w.openings){
    const a=item.center-item.width/2,b=item.center+item.width/2;
    if(b<=lo||a>=hi)continue;
    if(a<lo+.04-epsilon||b>hi-.04+epsilon)throw Error('The cut would split a door or window. Adjust the wall first.');
    openings.push({...item,center:item.center-lo});
  }
  return {...w,a:local(w,lo),b:local(w,hi),openings};
}

// Cut in each layout's original metric space before transforming any point.
function half(plan,door,side){
  const height=p=>{
    const h=sideOf(door.wall,p)*side;
    return Math.abs(h)<epsilon?0:h;
  };
  const walls=[],floors=[],props=[];
  let clipped=0,omitted=0;
  for(const w of plan.walls){
    if(w===door.wall)continue;
    const a=height(w.a),b=height(w.b);
    if(a===0&&b===0)throw Error('Use one continuous wall along each side of the join.');
    if(Math.max(a,b)<=0){omitted++;continue;}
    if(Math.min(a,b)>=0){walls.push(w);continue;}
    const length=range(w.a,w.b),cut=length*a/(a-b);
    walls.push(a>0?piece(w,0,cut):piece(w,cut,length));clipped++;
  }
  for(const f of plan.floors){
    const h=f.points.map(height);
    if(Math.max(...h)<=0){omitted++;continue;}
    if(Math.min(...h)>=0){floors.push(f);continue;}
    floors.push(clipFloor(f,height));clipped++;
  }
  for(const prop of plan.props){
    const h=height(prop.at);
    const r=(prop.angle-door.angle)*degree;
    const reach=(Math.abs(Math.sin(r))*prop.width+Math.abs(Math.cos(r))*prop.depth)/2;
    if(h+reach<=epsilon)omitted++;
    else if(h>=reach-epsilon)props.push(prop);
    else throw Error('A furnishing straddles the join. Move it to one side in the original layout.');
  }
  if(!walls.length&&!floors.length&&!props.length)throw Error('Nothing on this side. Reverse the chosen side of the wall.');
  return {walls,floors,props,omitted,clipped};
}

// Keep the first wall where both runs meet. Preserve full ends of the
// second wall outside its span, but never slice through an opening.
function ends(a,b,frame){
  const length=range(b.wall.a,b.wall.b);
  const sign=Math.cos((b.angle+frame.turn-a.angle)*degree)>0?1:-1;
  const lo=b.at-sign*a.at,hi=lo+sign*range(a.wall.a,a.wall.b);
  const start=Math.min(lo,hi),finish=Math.max(lo,hi);
  const parts=[];
  if(start>epsilon)parts.push(piece(b.wall,0,start));
  if(finish<length-epsilon)parts.push(piece(b.wall,finish,length));
  return parts;
}
function align(from,part,frame){
  const taken=new Set([...from.walls,...from.walls.flatMap(w=>w.openings),...from.props,...from.floors].map(v=>v.id));
  const point=p=>bringPoint(frame,p);
  let i=0;
  function fresh(){
    let id;
    do{id='join-'+(++i);}while(taken.has(id));
    return id;
  }
  return {
    walls:part.walls.map(w=>({...w,id:fresh(),a:point(w.a),b:point(w.b),
      openings:w.openings.map(o=>({...o,id:fresh()}))})),
    floors:part.floors.map(f=>({...f,id:fresh(),points:f.points.map(point)})),
    props:part.props.map(v=>({...v,id:fresh(),at:point(v.at),angle:angle(v.angle+frame.turn)})),
  };
}

export function matchDoors(a,b,sideA,sideB){
  if(!a||!b)throw Error('Choose a door in each layout.');
  if(![sideA,sideB].every(s=>s===1||s===-1))throw Error('Choose which sides to join.');
  if(Math.abs(a.width-b.width)>.05+epsilon||Math.abs(a.height-b.height)>.05+epsilon)
    throw Error('Match the width and height of both doors to within 5 cm. Check the scale in each source.');
  const width=Math.min(a.width,b.width),height=Math.min(a.height,b.height);
  if(width<2*radius||height<body)throw Error('Choose two openings with enough width and headroom for the player.');
  const frame={from:b.center,to:a.center,turn:angle(a.angle-b.angle+(sideA===sideB?180:0))};
  return {frame,width,height};
}

export function joinSpaces(first,second,options){
  const origin=layout(first),incoming=layout(second);
  const a=doors(origin).find(v=>v.id===options.a),b=doors(incoming).find(v=>v.id===options.b);
  const {sideA,sideB,depthA,depthB,intoA}=options;
  if(typeof intoA!=='boolean')throw Error('Choose a direction to walk.');
  if(![depthA,depthB].every(v=>Number.isFinite(v)&&v>=1&&v<=8))throw Error('Choose 1 to 8 metres on each side.');
  const {frame,width,height}=matchDoors(a,b,sideA,sideB);
  const A=half(origin,a,sideA),B=half(incoming,b,sideB);
  const extent=ends(a,b,frame);
  const replaced=b.wall.openings.length-1-extent.reduce((n,w)=>n+w.openings.length,0);
  B.walls.push(...extent);
  const added=align(origin,B,frame);
  const shared={...a.wall,openings:a.wall.openings.map(o=>o.id===a.id?{...o,width,height}:o)};
  const heading=angle(90-a.angle-(intoA?sideA:-sideA)*90);
  const mark=dist=>{
    const [east,north]=local(a.wall,a.at,dist*sideA);
    return {east,north,heading,pitch:0,height:1.63,fov:70,seconds:6};
  };
  const stops=[mark(-depthB),mark(depthA)];
  if(!intoA)stops.reverse();
  const plan=layout({...origin,walls:[shared,...A.walls,...added.walls],
    floors:[...A.floors,...added.floors],props:[...A.props,...added.props],
    start:stops[0],stops,basis:'inferred',source:origin.source||'Combined at a doorway by the creator. Check dimensions on both sides.'});
  const {walkHit,blocked,issues}=inspection(plan);
  const end=walk(compile(plan),plan.start,depthA+depthB,0),expected=stops[1];
  const miss=Math.hypot(end.east-expected.east,end.north-expected.north);
  const review={width,height,omittedA:A.omitted,omittedB:B.omitted,replaced,
    clipped:A.clipped+B.clipped,walkHit,cameraHit:blocked[0]??null,issues,miss,
    pass:!walkHit&&!blocked.length&&miss<.0001};
  return {plan,frame,added,review};
}

// This courtyard's long axis runs east. Its first door turns ninety degrees
// into the reading room when the two occupied sides are placed face to face.
export function court(){
  const plan=empty();
  plan.name='Lantern court';
  plan.start={east:-7,north:0,heading:90,pitch:0};
  Object.assign(addRoom(plan,[-10,-4],[0,4]),{roof:false,finish:'stone'});
  for(const w of plan.walls)Object.assign(w,{finish:'brick',height:1.1});
  for(const w of [plan.walls[1],plan.walls[3]]){
    w.height=3.3;
    Object.assign(addOpening(plan,w.id,4,'door'),{width:2,height:2.75});
  }
  for(const side of [-1,1]){
    for(const x of [-1.25,-7.9]){
      addProp(plan,'lamp',[x,2.05*side]);
      addProp(plan,'plant',[x,3.14*side]);
    }
    Object.assign(addProp(plan,'bench',[-4.4,2.84*side]),{width:2.45,finish:'cedar'});
    for(const x of [-.36,-3.1,-6.7,-9.64])
      Object.assign(addProp(plan,'block',[x,3.58*side]),{width:.57,depth:.56,height:2.6,finish:'lime'});
    for(const x of [-1.65,-5,-8.35])
      Object.assign(addProp(plan,'block',[x,3.58*side]),{width:1.8,depth:.3,height:1.35,finish:'cedar'});
  }
  return layout(plan);
}
