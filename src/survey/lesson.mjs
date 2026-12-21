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

// The known image positions apply only to the generated set in its
// original order. A fresh solve can reorder or omit pictures.
function lampMarks(record,urls,count=3){
  const {report,sources}=record;
  if(sources.length!==24||report.width!==720||report.height!==480||
    !sources.every((s,i)=>{
      const group=['01–08','09–16','17–24'][Math.floor(i/8)];
      const turn='The Tide Room · '+String(i+1).padStart(2,'0');
      const packet='The Tide Room · '+group+' · '+(i%8+1);
      return s.rights===practiceRights&&s.credit==='GameBrain'&&(s.title===turn||s.title===packet);
    }))return null;
  const pairs=[
    [13,16].map(i=>reference(i,-3.2,10)),
    [7,10].map(i=>reference(i,3.2,10)),
    [12,15].map(i=>reference(i,-3.91,11.91))
  ];
  if(pairs.slice(0,count).flat().some(m=>!urls[m.index]||!report.poses.some(p=>p.index===m.index)))return null;
  return pairs;
}

export function lesson(record,urls){
  const {capture,digest}=record;
  const pairs=lampMarks(record,urls);
  if(!pairs)return null;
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

// The two lamp bases are 6.4 m apart in the teaching set. Use a
// separately known camera span when the creator has no measured scale.
export function lampCheck(record,urls){
  const pairs=lampMarks(record,urls,2);
  if(!pairs)return null;
  const indices=[4,18];
  const poses=indices.map(i=>practiceView(i));
  const [a,b]=poses;
  const actual=Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
  const reference=record.options.baseline===null?{kind:'cameras',indices,actual}:null;
  if(reference&&!indices.every(i=>urls[i]&&record.report.poses.some(p=>p.index===i)))return null;
  return {reference,sample:{kind:'detail',pairs:pairs.slice(0,2),actual:6.4},tolerance:5};
}
