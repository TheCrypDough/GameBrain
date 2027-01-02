import {fromDrawings,rail,edge,through,steps} from './flights.mjs';
import {architecture,aperture} from './stair-mesh.mjs';
import {sample} from './transfer.mjs';
import {body,radius} from './navigation.mjs';
import {degree} from './geometry.mjs';
import {writeKit} from './kit.mjs';
import {assembleMesh,objects,solids} from './kit-mesh.mjs';
import {route,trail} from './location-route.mjs';
import {lane} from './stair-walk.mjs';

const prefix=i=>'level-'+(i+1)+'-';
const lift=([x,y,z],base)=>[x,y+base,z];

// A per-level prefix survives flattening in editors with a single namespace.
// Give each ceiling, furnishing and opening its own local pivot.
function display(stage,quality){
  const pivots=new Map();
  for(const [i,{base,plan}] of stage.layers.entries()){
    for(const pivot of objects(plan).values()){
      const name=prefix(i)+pivot.name;
      pivots.set(name,{name,translation:lift(pivot.translation,base),extras:{...pivot.extras,level:i+1}});
    }
  }
  for(const [i,flight] of stage.flights.entries()){
    const [x,n]=flight.center,name='flight-'+(i+1);
    pivots.set(name,{name,translation:[x,flight.base,-n],extras:{kind:'staircase',level:i+1}});
  }
  return {pivots,items:architecture(stage,quality,true)};
}

// Collision uses the real openings, a smooth inclined plane in place of
// individual treads, and guards that reach the upper floor on both sides.
export function locationCollision(stage){
  const items=[],pivots=new Map();
  function add(kind,owner,translation,shapes){
    const name='proxy-'+kind+'-'+(pivots.size+1);
    pivots.set(name,{name,translation,extras:{kind,owner}});
    for(const shape of shapes)items.push({...shape,id:name,surface:'blockout'});
  }
  for(const [i,{base,plan}] of stage.layers.entries()){
    const layer=solids(plan);
    for(const part of layer.items){
      const {translation,extras:{owner,kind}}=layer.pivots.get(part.id);
      const shapes=part.shape==='floor'
        ?aperture({...part,base:part.base+base},stage.flights[kind==='floor'?i-1:i])
        :[{...part,xyz:lift(part.xyz,base)}];
      add(kind,prefix(i)+owner,lift(translation,base),shapes);
    }
  }
  for(const [i,f] of stage.flights.entries()){
    function box(kind,x,z,y,width,height,length,tilt=0){
      const [east,north]=through(f,x,z),xyz=[east,f.base+y,-north];
      add(kind,'flight-'+(i+1),xyz,[{shape:'box',size:[width,height,length],xyz,rotation:[tilt,-f.heading,0]}]);
    }
    const slope=Math.atan2(f.rise,f.run),length=Math.hypot(f.run,f.rise),depth=.12;
    // Offset along the normal so both ends of the top surface are flush.
    box('ramp',0,depth/2*Math.sin(slope),f.rise/2-depth/2*Math.cos(slope),rail*2,depth,length,slope/degree);
    const width=edge-rail+.04;
    for(const side of [-1,1])box('guard',side*(edge-width/2),0,(f.rise+.94)/2,width,f.rise+.94,f.run);
    box('guard',0,-f.run/2,f.rise+.48,rail*2,.96,.065);
  }
  return {pivots,items};
}

// A renderer with indirect light sees considerably less sky through the
// floor opening than the realtime view. Two editable, diffused bounces
// light the risers from the lower room and the top landing.
function stairFill(set,time){
  const [color,gain]={afternoon:['#fff1de',1],sunset:['#ffdaac',.83],blue:['#c6dcff',.45]}[time];
  return set.flights.flatMap((f,i)=>[false,true].map(upper=>{
    const [east,north]=through(f,upper?-.18:.16,(upper?-.04:-.37)*f.run);
    const fraction=upper?.81:.36;
    const [x,n]=through(f,0,(fraction-.5)*f.run);
    const h=f.base+(upper?f.rise+1:Math.min(f.rise-.27,.15*f.rise+2.23));
    const direction=[x-east,f.base+f.rise*fraction-h,north-n];
    return {name:'Bounce_'+(i+1)+(upper?'_high':'_low'),color,watts:Math.round(gain*(upper?105:82)),
      width:.94,height:.55,eye:[east,h,-north],forward:direction.map(n=>n/Math.hypot(...direction))};
  }));
}

export function locationFiles({location,fields,quality,stage=false}){
  if(!['blockout','fast','full'].includes(quality))throw new Error('Choose a level of detail.');
  const set=fromDrawings(location);
  const {frames}=route(set,fields);
  const samples=frames.map(p=>({...sample(p),level:p.level,climb:p.climb}));
  const film={fps:24,start:samples[0],frames:samples};
  const {east,north,heading,pitch}=frames[0];
  const levels=set.layers.map(({base,plan},i)=>{
    const identify=o=>({...o,id:prefix(i)+o.id});
    const floors=plan.floors.map(identify);
    const walls=plan.walls.map(w=>({...identify(w),openings:w.openings.map(identify)}));
    const props=plan.props.map(p=>({...identify(p),levelBase:base}));
    return {base,floors,walls,props};
  });
  const plan={start:{east,north,heading,pitch},props:levels.flatMap(l=>l.props)};
  const visual=assembleMesh(plan,quality,film,display(set,quality));
  const collision=assembleMesh(plan,'blockout',null,locationCollision(set));
  const record={format:'gamebrain.location.v1',metres:true,axes:['east','up','south'],quality,plan,
    location:{levels,flights:set.flights.map(f=>({center:f.center,heading:f.heading,run:f.run,rise:f.rise,base:f.base,steps:steps(f)}))},
    walker:{radius,height:body,eye:1.63,lane,edge},film,
    marks:trail(frames).map(p=>frames.indexOf(p)),fill:quality==='blockout'?[]:stairFill(set,fields.light)};
  return writeKit(record,visual,collision,fields.light,stage);
}
