import { cameraBasis } from '../splats/renderer.mjs';
import { matchedBasis } from '../reconstruction/compare.mjs';

const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const along=(a,v,t)=>a.map((x,i)=>x+t*v[i]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const length=a=>Math.hypot(...a);
const normal=a=>a.map(v=>v/length(a));
const degrees=x=>x*180/Math.PI;
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const valid=(x,exp)=>typeof x==='string'&&exp.test(x);
const mismatch=()=>new Error('Choose a pinned, trained model with its original camera check.');

function mark(m){
  const {index,u,v}=m??{};
  if(!Number.isSafeInteger(index)||index<0||index>=48||!unit(u)||!unit(v))
    throw new Error('Choose a point inside the photo.');
  return {index,u,v};
}
function match(pair){
  if(!Array.isArray(pair)||pair.length!==2)throw new Error('Mark the same detail in two photos.');
  const [a,b]=pair.map(mark);
  if(a.index===b.index)throw new Error('Choose two different photos.');
  return [a,b];
}
export function registration(data){
  const {capture,digest,span,area,pairs}=data??{};
  if(!valid(capture,/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)||!valid(digest,/^[a-f0-9]{64}$/))
    throw mismatch();
  if(span!==null&&(!Number.isFinite(span)||span<.1||span>500))
    throw new Error('Enter 0.1 to 500 metres between A and B, or leave the distance empty.');
  if(!['path','markers'].includes(area))throw new Error('Choose the area to enclose.');
  if(!Array.isArray(pairs)||pairs.length!==3)throw new Error('Choose three points on the ground.');
  const {edges=[]}=data;
  if(!Array.isArray(edges)||edges.length>32)throw new Error('Use up to 32 traced walls.');
  const walls=edges.map(edge=>{
    if(!Array.isArray(edge)||edge.length!==2)throw new Error('Mark each end of the base of the wall.');
    return edge.map(mark);
  });
  return {capture,digest,span,area,pairs:pairs.map(match),...(walls.length&&{edges:walls})};
}
function camera(report,index){
  const p=report.poses.find(v=>v.index===index);
  if(!p)throw new Error('Choose a photo with a recovered camera.');
  return {...matchedBasis(p,{east:0,north:0,height:0}),eye:p.center};
}
export function project(report,point,index){
  const {eye,forward,right,up}=camera(report,index);
  const d=sub(point,eye),z=dot(d,forward);
  if(z<=1e-8)return null;
  return {index,u:.5+dot(d,right)*report.focal/(z*report.width),v:.5-dot(d,up)*report.focal/(z*report.height)};
}
function ray(report,{index,u,v}){
  const {eye,forward,right,up}=camera(report,index);
  const heading=along(forward,right,(u-.5)*report.width/report.focal);
  return {eye,direction:normal(along(heading,up,(.5-v)*report.height/report.focal))};
}

// Intersect the plane through both camera centres and the first ray with
// the second image. Clip to the photo before drawing the correspondence guide.
export function line(report,source,index){
  const a=ray(report,source),b=camera(report,index);
  const n=cross(sub(b.eye,a.eye),a.direction);
  const x=dot(n,b.right)*report.width,y=-dot(n,b.up)*report.height;
  const c=dot(n,b.forward)*report.focal-(x+y)*.5;
  const ends=[];
  function end(u,v){
    if(unit(u)&&unit(v)&&!ends.some(q=>Math.hypot(q[0]-u,q[1]-v)<1e-7))ends.push([u,v]);
  }
  for(const t of [0,1]){
    if(Math.abs(y)>1e-9)end(t,(-c-t*x)/y);
    if(Math.abs(x)>1e-9)end((-c-t*y)/x,t);
  }
  return ends;
}

export function intersect(report,pair){
  const marks=match(pair);
  const [{eye:p,direction:a},{eye:q,direction:b}]=marks.map(m=>ray(report,m));
  const w=sub(p,q),t=dot(a,b),det=1-t*t;
  const angle=degrees(Math.acos(Math.min(1,Math.abs(t))));
  if(angle<2||length(w)<1e-6)
    throw new Error('Too little change in angle. Pick a second photo taken farther to the side.');
  // Midpoint of the shortest segment between the rays.
  const s=(t*dot(b,w)-dot(a,w))/det,r=(dot(b,w)-t*dot(a,w))/det;
  if(Math.min(s,r)<=0)throw new Error('The rays meet behind a camera. Check left and right.');
  const left=along(p,a,s),right=along(q,b,r);
  const point=left.map((v,i)=>(v+right[i])/2);
  const error=Math.max(...marks.map(m=>{
    const hit=project(report,point,m.index);
    return hit?Math.hypot((m.u-hit.u)*report.width,(m.v-hit.v)*report.height):Infinity;
  }));
  if(error>4)throw new Error('The marks miss by more than 4 px. Match the same detail on the guide line.');
  return {point,angle,error};
}

export function toLocal({rows,origin,scale},p){
  const v=sub(p,origin);
  const [east,height,z]=rows.map(row=>dot(row,v)*scale);
  return {east,height,north:-z};
}
export function fromGround({origin,rows,scale},[east,north]){
  return along(along(origin,rows[0],east/scale),rows[2],-north/scale);
}
export function onGround(report,frame,m){
  const {eye,direction}=ray(report,mark(m));
  const slope=dot(frame.rows[1],direction);
  const t=dot(frame.rows[1],sub(frame.origin,eye))/slope;
  if(!(slope<-.025&&t>0))throw new Error('Pick the base of the wall, below the horizon.');
  const {east,north}=toLocal(frame,along(eye,direction,t));
  if(Math.max(Math.abs(east),Math.abs(north))>500)throw new Error('Choose a closer detail within 500 m.');
  return [east,north];
}
// Keep the measured eye and forward vector in the editable floor frame.
// The level camera drops sensor roll. Rotate the optional reference image
// around its centre by the difference between the two camera bases.
export function cameraOnFloor(frame,pose,fov){
  const turn=v=>frame.rows.map(r=>dot(r,v));
  const [x,y,z]=turn(pose.forward);
  return {...toLocal(frame,pose.center),heading:(degrees(Math.atan2(x,-z))+360)%360,
    pitch:degrees(Math.asin(Math.max(-1,Math.min(1,y)))),fov};
}

export function photoRotation(frame,pose,local){
  const basis=cameraBasis({...local,up:local.height});
  const right=matchedBasis(pose,local).right;
  const axis=frame.rows.map(r=>dot(r,right));
  return Math.atan2(-dot(axis,basis.up),dot(axis,basis.right));
}

export function fit(record,input){
  const anchor=registration(input);
  if(!record.pinned||record.capture!==anchor.capture||record.digest!==anchor.digest||record.kind==='coverage')
    throw mismatch();
  const {report,options}=record;
  const matches=anchor.pairs.map((pair,i)=>{
    try{return intersect(report,pair);}
    catch(e){throw new Error('ABC'[i]+' · '+e.message);}
  });
  const [a,b,c]=matches.map(m=>m.point);
  const base=sub(b,a),width=length(base);
  if(width<1e-5)throw new Error('Pick A and B farther apart.');
  const scale=anchor.span===null?1:anchor.span/width;
  if(options.baseline!==null&&Math.abs(scale-1)>.12)
    throw new Error('A–B and the saved camera distance disagree by over 12%. Check the tape and both photos.');
  const east=normal(base),ac=sub(c,a);
  const axis=cross(east,ac),depth=length(axis)*scale;
  if(!(depth>=.25&&depth>=length(ac)*scale*.06&&scale>=.00001&&scale<=10000))
    throw new Error('Choose C farther off the A–B line on the same flat surface.');
  const up=normal(axis).map(v=>axis[1]<0?-v:v);
  if(up[1]<.55)throw new Error('This looks like a wall. Choose three points on level ground.');
  const rows=[east,up,cross(east,up)];
  const frame={origin:a,rows,scale,depth,matches,span:width*scale,metric:anchor.span!==null||options.baseline!==null};
  const cameras=report.poses.map(p=>({index:p.index,...cameraOnFloor(frame,p,report.fov)}));
  if(cameras.some(p=>p.height<=.02))throw new Error('A camera falls below this floor. Check the three matches and the height of C.');
  const edges=(anchor.edges??[]).map(edge=>edge.map(m=>onGround(report,frame,m)));
  return {...frame,cameras,edges,marks:matches.map(m=>toLocal(frame,m.point))};
}

// The viewer packs a centre and three oriented footprint axes into four
// vec4s. Translate only the centre. Preserve each opacity and colour lane.
export function placeSplats({data,center},{origin,rows,scale}){
  const delta=sub(center,origin);
  for(let i=0;i<data.length;i+=4){
    const position=i%16===0;
    const x=data[i]+(position?delta[0]:0),y=data[i+1]+(position?delta[1]:0),z=data[i+2]+(position?delta[2]:0);
    for(let k=0;k<3;k++){
      const r=rows[k];
      data[i+k]=(r[0]*x+r[1]*y+r[2]*z)*scale;
    }
  }
  return data;
}
