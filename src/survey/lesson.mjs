import { practiceView,practiceRights } from '../reconstruction/practice.mjs';
import { cameraBasis } from '../splats/renderer.mjs';
import { fit } from './frame.mjs';

function reference(index,east,north){
  const camera=practiceView(index);
  const {eye,right,forward,up}=cameraBasis({...camera,up:camera.height});
  const relative=[east-eye[0],-eye[1],-north-eye[2]];
  const dot=axis=>axis.reduce((a,v,i)=>a+relative[i]*v,0);
  const scale=.5/Math.tan(camera.fov*Math.PI/360)/dot(forward);
  return {index,u:.5+scale*dot(right),v:.5-1.5*scale*dot(up)};
}

// Use known geometry only for an opt-in teaching overlay. Check the
// recovered trajectory against all practice positions before offering it.
export function lesson(record,urls){
  const {report,sources,capture,digest}=record;
  if(sources.length!==24||report.width!==720||report.height!==480||
    !sources.every(s=>s.rights===practiceRights&&s.credit==='GameBrain'&&s.title.startsWith('The Tide Room · ')))return null;
  const pairs=[
    [13,16].map(i=>reference(i,-3.2,10)),
    [7,10].map(i=>reference(i,3.2,10)),
    [12,15].map(i=>reference(i,-3.91,11.91))
  ];
  if(pairs.flat().some(m=>!urls[m.index]))return null;
  try{
    const sample={capture,digest,area:'path',span:6.4,pairs};
    const {cameras}=fit(record,sample);
    for(const hit of cameras){
      const v=practiceView(hit.index);
      if(Math.hypot(hit.east-v.east-3.2,hit.north-v.north+10,hit.height-v.height)>.25)return null;
    }
    return sample;
  }catch{return null;}
}
