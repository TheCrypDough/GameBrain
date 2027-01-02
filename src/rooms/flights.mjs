import {degree,plus,minus,rotate,segment,contains,area} from './geometry.mjs';
import {compile} from './navigation.mjs';

// East/north 2D coordinates. "from" and "to" mark the SAME centre of
// the stairwell on the two drawings, not the bottom and top steps.
export const rail=.68,edge=.75,apron=.94;
export const through=(a,x,z)=>plus(a.center,rotate([x,z],-a.heading));
export const along=(a,p)=>rotate(minus(p,a.center),a.heading);
export const outline=(a,x=edge,z=a.run/2)=>[[-x,-z],[x,-z],[x,z],[-x,z]].map(v=>through(a,...v));

export function fromDrawings({spec,plans}){
  return connect(spec,new Map(spec.levels.map((id,i)=>[id,plans[i]])));
}

function fail(message){throw new Error(message);}
function number(n,lo,hi,message){
  if(!Number.isFinite(n)||n<lo||n>hi)fail(message);
  return n;
}
function point(p){
  if(!Array.isArray(p)||p.length!==2)fail('Place both ends on the plans.');
  return p.map(n=>number(n,-500,500,'Keep the stairs within 500 m of the plan centre.'));
}
export function specification(input){
  const {name,levels,stairs}=input??{};
  if(typeof name!=='string'||!name.trim()||name.trim().length>80)fail('Name the location in 1–80 characters.');
  if(!Array.isArray(levels)||levels.length<2||levels.length>5||!Array.isArray(stairs)||stairs.length!==levels.length-1)
    fail('Connect two to five floors with one flight between each pair.');
  for(const id of levels)if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))fail('Choose a saved plan on each floor.');
  return {name:name.trim(),levels:[...levels],stairs:stairs.map(s=>({
    from:point(s?.from),to:point(s.to),
    heading:number(s.heading,-360,360,'Use a compass bearing between −360° and 360°.'),
    rise:number(s.rise,2.4,6,'Space floors 2.4 to 6 m apart.'),
    run:number(s.run,2.4,12,'Use a stair length of 2.4 to 12 m.')
  }))};
}

function onEdge(a,b,corners){
  return corners.some((p,i)=>segment(a,b,p,corners.at(i-1)));
}
function crosses(points,corners){
  return points.some((p,i)=>onEdge(p,points.at(i-1),corners));
}
function overlap(a,b){
  return contains(a,...b[0])||contains(b,...a[0])||crosses(a,b);
}
function bounds(points){
  const x=points.map(p=>p[0]),y=points.map(p=>p[1]);
  const left=Math.min(...x),right=Math.max(...x),bottom=Math.min(...y),top=Math.max(...y);
  return {left,right,bottom,top,width:right-left,depth:top-bottom,
    center:[(left+right)/2,(bottom+top)/2]};
}
function obstacle(part){
  const {center,angle,width,depth}=part;
  const points=outline({center,heading:-angle},width/2,depth/2);
  return {points,box:bounds(points)};
}
export function drawing(plan){
  const model=compile(plan);
  const floors=plan.floors.map(({points})=>({points,box:bounds(points),size:area(points)}));
  const top=Math.max(2.26,...plan.walls.map(w=>w.height+.08),...plan.props.map(p=>p.height),
    ...model.ceilings.map(f=>f.height+.23));
  return {plan,model,floors,top,obstacles:model.parts.map(obstacle)};
}

function apart(a,b){
  return a.left>b.right||a.right<b.left||a.bottom>b.top||a.top<b.bottom;
}
// Test both long edges and both ends, including a recess in a concave
// outline or a thin partition between the two proposed landings.
export function conflict(layer,flight,prior){
  const rect=outline(flight,edge+.06,flight.run/2+apron),box=bounds(rect);
  let floor=false;
  for(const f of layer.floors){
    if(apart(box,f.box))continue;
    const {points}=f;
    if(!overlap(points,rect))continue;
    if(floor||!contains(points,...rect[0])||crosses(points,rect))
      return 'Keep both landings inside one floor without crossing a slab edge.';
    floor=true;
  }
  if(!floor)return 'Place the stairs inside a drawn floor.';
  if(prior&&overlap(rect,outline(prior,edge+.06,prior.run/2+apron)))
    return 'Separate this flight from the other stairs on this floor.';
  if(layer.obstacles.some(p=>!apart(box,p.box)&&overlap(p.points,rect)))
    return 'Move the stairs clear of walls and furniture.';
  return '';
}

function shiftPose(v,[x,y]){
  return {...v,east:v.east+x,north:v.north+y};
}
function move(plan,d){
  const shift=p=>plus(p,d);
  const walls=plan.walls.map(w=>({...w,a:shift(w.a),b:shift(w.b)}));
  const floors=plan.floors.map(f=>({...f,points:f.points.map(shift)}));
  const props=plan.props.map(p=>({...p,at:shift(p.at)}));
  if(floors.some(f=>f.points.some(v=>v.some(n=>Math.abs(n)>500))))
    fail('Keep the joined floors within 500 m of the lower plan centre.');
  return {...plan,floors,props,walls,start:shiftPose(plan.start,d),stops:plan.stops.map(s=>shiftPose(s,d))};
}
export const steps=f=>Math.ceil(f.rise/.19);

export function connect(input,plans){
  const saved=specification(input);
  let offset=[0,0],base=0,weight=0;
  const layers=[],flights=[];
  for(const [i,id] of saved.levels.entries()){
    const plan=plans.get(id);
    if(!plan?.floors.length)fail('Choose a saved plan with a floor for level '+(i+1)+'.');
    weight+=plan.props.length+plan.walls.length+plan.floors.length;
    if(weight>900)fail('Keep the combined set to 900 walls, furnishings and floors.');
    const layer={...drawing(move(plan,offset)),base,offset};
    const prior=flights.at(-1);
    if(prior){
      const issue=conflict(layer,prior);
      if(issue)fail('Floor '+(i+1)+' · '+issue);
    }
    layers.push(layer);
    const s=saved.stairs[i];
    if(!s)continue;
    const flight={...s,center:plus(s.from,offset),base};
    if(layer.top+.13>s.rise+1e-8)fail('Allow at least '+minRise(layer)+' m above floor '+(i+1)+' for its walls, ceiling and furniture.');
    if(s.run<steps(s)*.22-1e-8)fail('Lengthen flight '+(i+1)+' to at least '+(steps(s)*.22).toFixed(2)+' m for the steps.');
    const issue=conflict(layer,flight,prior);
    if(issue)fail('Floor '+(i+1)+' · '+issue);
    flights.push(flight);
    base+=s.rise;
    offset=minus(flight.center,s.to);
  }
  return {saved,layers,flights};
}
export const minRise=layer=>Math.ceil((layer.top+.13-1e-8)*100)/100;

// A bounded, deterministic search. Prefer the existing drawing origin
// and common alignment, then try the largest clear areas on either plan.
function candidates(layer,axis){
  const list=[];
  for(const f of [...layer.floors].sort((a,b)=>b.size-a.size).slice(0,5)){
    const {width,depth,center}=f.box;
    const a=axis.heading*degree,w=2*(edge+.06),d=axis.run+2*apron;
    const dx=width-Math.abs(w*Math.cos(a))-Math.abs(d*Math.sin(a));
    const dy=depth-Math.abs(w*Math.sin(a))-Math.abs(d*Math.cos(a));
    if(dx<=0||dy<=0)continue;
    const choices=[0,-.43,.43,-.23,.23,-.34,.34];
    for(const x of choices)for(const y of choices)list.push(plus(center,[dx*x,dy*y]).map(z=>Math.round(z*100)/100));
  }
  return list;
}
function find(layer,s,prior,preferred){
  const valid=p=>!conflict(layer,{...s,center:p},prior);
  if(preferred&&valid(preferred))return preferred;
  return candidates(layer,s).find(valid);
}

export function suggest(lower,upper,prev,match){
  const a=drawing(lower),b=drawing(upper);
  const rise=match?.rise??Math.min(6,Math.ceil(minRise(a)*10)/10);
  const prior=prev&&{...prev,center:prev.to};
  const first=l=>l.floors[0]?.box.center??[0,0];
  const runs=match?[match.run]:[.27,.23].map(t=>Math.max(2.4,Math.ceil(steps({rise})*t*10)/10));
  for(const run of runs)for(const heading of match?[match.heading]:[0,90,45,135]){
    const s={rise,run,heading};
    const from=find(a,s,prior);
    if(!from)continue;
    const to=find(b,s,null,from);
    if(to)return {...s,from,to};
  }
  return {rise,run:runs[0],heading:match?.heading??0,from:first(a),to:first(b)};
}

// Floors drawn from one survey already share the same east/north coordinates.
// Look for ONE clear strip. Do not translate a storey to create an opening.
export function registered(lower,upper,rise,previous,next,match,landings=[]){
  const a=drawing(lower),b=drawing(upper);
  const prior=previous&&{...previous,center:previous.to};
  const above=next&&{...next,center:next.from};
  const runs=match?[match.run]:[.27,.22].map(t=>Math.max(2.4,Math.ceil(steps({rise})*t*100-1e-7)/100));
  for(const run of runs)for(const heading of match?[match.heading]:[0,90,45,135]){
    const s={rise,run,heading};
    const strip=[...landings,...candidates(a,s),...candidates(b,s)];
    for(const center of strip){
      const f={...s,center};
      if(!conflict(a,f,prior)&&!conflict(b,f,above))return {...s,from:[...center],to:[...center]};
    }
  }
  const point=match?.from??landings[0]??a.floors[0].box.center;
  return {rise,run:runs[0],heading:match?.heading??0,from:[...point],to:[...point]};
}
