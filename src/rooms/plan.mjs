import { skyReading } from './daylight.mjs';
import { layoutAnchor } from '../survey/passage.mjs';
import { range,triangles,ontoPlan } from './geometry.mjs';

export const materials={
  lime:'Warm plaster',cedar:'Cedar',stone:'Limestone',brick:'Kiln brick',
  steel:'Midnight blue',oak:'Honey oak',jade:'Sea glass',brass:'Brass',red:'Rust',chalk:'Porcelain',
};
export const furniture={
  table:['Table',1.8,.9,.8,'oak'],cabinet:['Bookcase',1.5,.5,2.15,'cedar'],
  sofa:['Sofa',2.25,.95,.88,'jade'],bench:['Bench',1.5,.5,.48,'oak'],
  plant:['Potted palm',.58,.58,1.65,'red'],lamp:['Reading lamp',.38,.38,1.9,'brass'],
  model:['Orrery',1.55,1.55,2.45,'brass'],block:['Solid block',1,1,1,'stone'],
  coats:['Ten school coats',3.74,.54,1.8,'oak'],post:['Post counter with a paper crown',2.66,.76,1.5,'cedar'],
};
export function empty(){
  return {name:'Untitled layout',basis:'design',source:'',sheet:null,
    start:{east:0,north:-5,heading:0,pitch:0},walls:[],floors:[],props:[],stops:[]};
}

function limit(v,min,max,what){
  if(!Number.isFinite(v)||v<min||v>max)throw new Error(`Keep ${what} between ${min} and ${max}.`);
  return v;
}
const metric=(v,label)=>limit(v,-500,500,label);
const angle=v=>limit(v,-360,360,'the angle');
function list(v,count,what){
  if(!Array.isArray(v)||v.length>count)throw new Error(`Use up to ${count} ${what}.`);
  return v;
}
function point(p,unit=false){
  if(!Array.isArray(p)||p.length!==2)throw new Error('Mark a point with two coordinates.');
  return p.map(v=>unit?limit(v,-.0001,1.0001,'the reference mark'):metric(v,'coordinates'));
}
function words(v,max,title,optional=false){
  if(typeof v!=='string'||!optional&&!v.trim()||v.trim().length>max||
    /[\x00-\x08\x0b-\x1f\x7f]/.test(v))throw new Error(`Enter ${title} in up to ${max} characters.`);
  return v.trim();
}
function pick(v,options,label){
  if(typeof v!=='string'||!options.includes(v))throw new Error(`Choose ${label}.`);
  return v;
}
function finish(v){
  return pick(v,Object.keys(materials),'a finish');
}
export function pose(v){
  return {east:metric(v.east,'east'),north:metric(v.north,'north'),heading:angle(v.heading),
    pitch:limit(v.pitch,-85,85,'pitch')};
}
export function mark(v){
  return {...pose(v),height:limit(v.height,.4,5,'camera height'),fov:limit(v.fov,25,105,'field of view'),
    seconds:limit(v.seconds,.25,12,'the move duration')};
}
function reference(v){
  if(v===null)return null;
  if(typeof v.pin!=='string'||!/^[a-f0-9-]{36}$/.test(v.pin))
    throw new Error('Choose a pinned floor plan.');
  const sheet={pin:v.pin,center:point(v.center),width:limit(v.width,.3,800,'the sheet width'),
    aspect:limit(v.aspect,.05,20,'the image aspect ratio'),angle:angle(v.angle),measure:null};
  if(sheet.width/sheet.aspect>1000)throw new Error('Make the sheet smaller.');
  if(v.measure!==null){
    const m=v.measure,a=point(m.a,true),b=point(m.b,true);
    const metres=limit(m.metres,.01,800,'the measured distance');
    if(Math.abs(range(ontoPlan(sheet,a),ontoPlan(sheet,b))-metres)>.00001)
      throw new Error('Measure the plan again after changing scale.');
    sheet.measure={a,b,metres};
  }
  return sheet;
}
function gaps(w,id){
  const length=range(w.a,w.b);
  let edge=0;
  const values=list(w.openings,16,'openings on a wall').map(o=>{
    const kind=pick(o.kind,['door','window'],'a door or window');
    const sill=kind==='door'?limit(o.sill,0,0,'the door sill'):limit(o.sill,0,10,'the window sill');
    const height=limit(o.height,.1,10,'the opening height'),width=limit(o.width,.1,40,'the opening width');
    const center=limit(o.center,0,length,'distance from the start of the wall');
    if(sill+height>w.height+.000001)throw new Error('The top of the opening is above the wall.');
    return {id:id(o.id),kind,center,width,height,sill};
  }).sort((a,b)=>a.center-b.center);
  for(const o of values){
    if(o.center-o.width/2<edge+.04-.000001||o.center+o.width/2>length-.04+.000001)
      throw new Error('Keep openings at least 4 cm apart and inside the wall. Check for overlaps.');
    edge=o.center+o.width/2;
  }
  return values;
}

// Shared by the editor, private save route and exporters. Only these values
// are part of a layout. Source imagery is always referenced by version.
export function layout(value){
  const ids=new Set();
  function id(v){
    if(typeof v!=='string'||!/^[a-z][a-z0-9-]{0,31}$/.test(v)||ids.has(v))
      throw new Error('Every object needs a different identifier.');
    ids.add(v);
    return v;
  }
  const basis=pick(value.basis,['design','inferred','measured'],'how this layout was made');
  const source=words(value.source,240,'a note about what you measured',basis!=='measured');
  const sheet=reference(value.sheet);
  const walls=list(value.walls,256,'walls').map(w=>{
    const a=point(w.a),b=point(w.b);
    if(range(a,b)<.25)throw new Error('Make each wall at least 25 cm long.');
    const height=limit(w.height,.2,12,'wall height'),thickness=limit(w.thickness,.06,1,'wall thickness');
    return {id:id(w.id),a,b,finish:finish(w.finish),height,thickness,openings:gaps({...w,a,b,height},id)};
  });
  if(walls.reduce((sum,w)=>sum+w.openings.length,0)>384)
    throw new Error('Use up to 384 openings in one layout.');
  const floors=list(value.floors,64,'floors').map(f=>{
    const points=list(f.points,128,'corners').map(p=>point(p));
    triangles(points);
    if(typeof f.roof!=='boolean')throw new Error('Choose whether to cover the floor.');
    return {id:id(f.id),points,finish:finish(f.finish),roof:f.roof,height:limit(f.height,.2,12,'ceiling height')};
  });
  const props=list(value.props,192,'furnishings').map(v=>({
    id:id(v.id),kind:pick(v.kind,Object.keys(furniture),'a furnishing'),at:point(v.at),
    width:limit(v.width,.1,100,'width'),depth:limit(v.depth,.1,100,'depth'),
    height:limit(v.height,.1,12,'height'),angle:angle(v.angle),finish:finish(v.finish),
  }));
  const stops=list(value.stops,8,'camera marks').map(mark);
  if(stops.slice(0,-1).reduce((n,m)=>n+m.seconds,0)>20.000001)
    throw new Error('Keep the camera run to 20 seconds or less.');
  return {name:words(value.name,80,'a layout name'),basis,source,sheet,start:pose(value.start),walls,floors,props,stops,
    ...(value.daylight!==undefined&&{daylight:skyReading(value.daylight)}),
    ...(value.anchor!==undefined&&{anchor:layoutAnchor(value.anchor)})};
}

function next(plan,prefix){
  const used=new Set([...plan.walls,...plan.walls.flatMap(w=>w.openings),
    ...plan.props,...plan.floors].map(v=>v.id));
  let index=1;
  while(used.has(prefix+index))index++;
  return prefix+index;
}
const close=(a,b)=>range(a,b)<.001;
export function addWall(plan,a,b){
  if(range(a,b)<.25)throw new Error('Make each wall at least 25 cm long.');
  const prior=plan.walls.find(w=>close(a,w.a)&&close(b,w.b)||close(a,w.b)&&close(b,w.a));
  if(prior)return prior;
  const w={id:next(plan,'w'),a:[...a],b:[...b],height:3.3,thickness:.18,finish:'lime',openings:[]};
  plan.walls.push(w);
  return w;
}
export function addFloor(plan,points){
  triangles(points);
  const f={id:next(plan,'f'),points:points.map(v=>[...v]),finish:'oak',roof:true,height:3.3};
  plan.floors.push(f);
  return f;
}
export function addRoom(plan,a,b){
  const [x0,x1]=[a[0],b[0]].sort((x,y)=>x-y),[y0,y1]=[a[1],b[1]].sort((x,y)=>x-y);
  if(x1-x0<.5||y1-y0<.5)throw new Error('Pick opposite corners at least half a metre apart.');
  const points=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
  const floor=addFloor(plan,points);
  points.forEach((p,i)=>addWall(plan,p,points[(i+1)%4]));
  return floor;
}
export function addOpening(plan,wallId,center,kind){
  const w=plan.walls.find(w=>w.id===wallId);
  if(!w)throw new Error('Click a wall to add an opening.');
  const door=kind==='door';
  const o={id:next(plan,'o'),kind,center,width:door?1.2:1.45,height:door?2.35:1.6,sill:door?0:.85};
  w.openings=gaps({...w,openings:[...w.openings,o]},v=>v);
  return w.openings.find(v=>v.id===o.id);
}
export function addProp(plan,kind,at){
  const [,width,depth,height,tone]=furniture[kind];
  const v={id:next(plan,'p'),kind,at:[...at],width,depth,height,angle:0,finish:tone};
  plan.props.push(v);
  return v;
}
export function findItem(plan,id){
  for(const wall of plan.walls){
    if(wall.id===id)return {item:wall,group:'walls'};
    const item=wall.openings.find(o=>o.id===id);
    if(item)return {item,group:'openings',wall};
  }
  for(const group of ['props','floors']){
    const item=plan[group].find(v=>v.id===id);
    if(item)return {item,group};
  }
  return null;
}
export function remove(plan,id){
  const match=findItem(plan,id);
  if(!match)throw new Error('Choose something on the plan first.');
  const list=(match.wall||plan)[match.group];
  list.splice(list.indexOf(match.item),1);
}
