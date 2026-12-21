import { layout } from './plan.mjs';
import { degree } from './geometry.mjs';
import { toLocal } from '../survey/frame.mjs';

// Treat user-assigned IDs like names. Only carry the shapes and camera marks.
export function exportPlan(input){
  const plan=layout({...input,anchor:undefined,sheet:null,name:'Imported layout',source:'',basis:'design'});
  const counters=new Map();
  function rename(obj,kind){
    const n=(counters.get(kind)||0)+1;
    counters.set(kind,n);
    obj.id=kind+'-'+n;
  }
  for(const f of plan.floors)rename(f,'floor');
  for(const w of plan.walls){
    rename(w,'wall');
    for(const o of w.openings)rename(o,o.kind);
  }
  for(const v of plan.props)rename(v,v.kind);
  return plan;
}

export function sample({east,north,heading,pitch,height=1.63,fov=72}){
  const h=heading*degree,p=pitch*degree;
  return {eye:[east,height,-north],forward:[Math.sin(h)*Math.cos(p),Math.sin(p),-Math.cos(h)*Math.cos(p)],
    heading,pitch,horizontalFov:fov};
}

export function placement(frame){
  const {origin,rows,scale,metric}=frame;
  // C:(x,y,z) -> (-z,x,y). The import already applies C and converts
  // metres to centimetres. Only C * rows * C^-1 belongs on the actor.
  const [x,y,z]=rows;
  const rotationRows=[z.map(v=>-v),x,y].map(([a,b,c])=>[-c,a,b]);
  const {east,north,height}=toLocal(frame,[0,0,0]);
  const unreal={space:'Right Handed - X=Right Y=Up Z=Back',importScale:100,rotationRows,
    translationCm:[north*100,east*100,height*100],scale};
  return {origin,rows,scale,metric,unreal};
}
