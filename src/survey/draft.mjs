import { fit,registration } from './frame.mjs';
import { addRoom,addWall,empty,layout } from '../rooms/plan.mjs';

const limits=values=>[Math.min(...values),Math.max(...values)];
function extent(markers,route,key){
  const [lo,hi]=limits(markers.map(v=>v[key]));
  if(!route.length)return [lo,hi];
  const [a,b]=limits(route.map(v=>v[key]));
  return [Math.min(lo,a-.85),Math.max(hi,b+.85)];
}
export function measure(record,input){
  const anchor=registration(input),frame=fit(record,anchor);
  const {marks,cameras}=frame;
  const route=anchor.area==='path'?cameras.filter(v=>record.view.selected.includes(v.index)):[];
  if(anchor.area==='path'&&route.length<2)
    throw new Error('There is no continuous camera path. Choose just the marked area.');
  const [x0,x1]=extent(marks,route,'east'),[z0,z1]=extent(marks,route,'north');
  if(Math.min(x1-x0,z1-z0)<1)
    throw new Error('Allow at least a metre in each direction. Spread the points out or include the camera path.');
  if(Math.max(...[x0,x1,z0,z1].map(Math.abs))>500)
    throw new Error('The area is too large for the editor. Keep each coordinate within 500 m of A.');
  const plan=empty();
  plan.name='Ground study';
  plan.anchor=anchor;
  plan.basis='inferred';
  const scale=anchor.span!==null?'A–B set to '+anchor.span+' m':frame.metric?'Camera distance supplied':'Approximate preview scale';
  plan.source=scale+'. Three marks define a plane. The perimeter is a proposed play area. Check the ground and add obstacles in Plan.';
  const floor=addRoom(plan,[x0,z0],[x1,z1]);
  floor.roof=false;floor.finish='stone';
  for(const [a,b] of frame.edges){
    const n=plan.walls.length;
    const wall=addWall(plan,a,b);
    if(plan.walls.length===n)throw new Error('This wall is already on the plan.');
    wall.finish='brick';
  }
  // A high or steep aerial camera can define the area even when the editor
  // cannot replay its angle. Never silently skip a stop or clamp its height.
  if(route.length&&route.every(v=>v.height>=.4&&v.height<=5&&Math.abs(v.pitch)<=85))
    plan.stops=route.map(v=>({...v,fov:Math.max(25,v.fov),seconds:2}));
  plan.start=route.length?{...route[0],pitch:Math.max(-85,Math.min(85,route[0].pitch))}:
    {east:(x0+x1)/2,north:(z0+z1)/2,heading:marks[2].north>0?0:180,pitch:0};
  return {plan:layout(plan),frame,scale,width:x1-x0,depth:z1-z0};
}
