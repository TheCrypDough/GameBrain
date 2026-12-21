import { cameraMark,poseRows } from './coverage.mjs';

const inRange=(x,lo,hi)=>Number.isFinite(x)&&x>=lo&&x<=hi;
const vector=(a,n,limit)=>Array.isArray(a)&&a.length===n&&a.every(v=>inRange(v,-limit,limit));
const weak=()=>new Error('Could not place this photo reliably. Use a sharp view with more shared details, the same lens and the same crop.');
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const middle=sorted=>.5*(sorted[Math.floor(sorted.length/2)]+sorted[Math.floor((sorted.length-1)/2)]);

// The model used for display may have a different origin after training.
// Always start from the fixed camera check, then apply the display offset once.
export function markFor({report,view},pose){
  return cameraMark(pose,view.center,report.fov);
}

// Independently project the original landmarks through the proposed camera.
// Counts, error, spread and support come from this computation. No image,
// 2D coordinates or original landmark indices need to go in the saved check.
export function checkNewView(report,points,result){
  const {q,t,observations}=result??{};
  const {width,height,focal,poses,retained}=report;
  if(!vector(q,4,1.000001)||Math.abs(Math.hypot(...q)-1)>1e-6||!vector(t,3,60000)||
     !Array.isArray(observations)||!inRange(observations.length,20,Math.min(retained,12000))||
     !Buffer.isBuffer(points)||points.length!==retained*15)throw weak();
  const rows=poseRows(q);
  const center=[0,1,2].map(i=>dot(rows.map(row=>-row[i]),t));
  if(!vector(center,3,19000))throw weak();
  const known=new Set(poses.map(v=>v.index));
  const landmarks=new Set(),pixels=new Set(),counts=new Map();
  const cells=Array(12).fill(0),errors=[];
  let left=width,top=height,right=0,bottom=0;
  for(const observation of observations){
    if(!Array.isArray(observation)||observation.length!==4)throw weak();
    const [index,x,y,support]=observation;
    if(!Number.isInteger(index)||!inRange(index,0,retained-1)||landmarks.has(index)||
       !inRange(x,0,width)||!inRange(y,0,height)||!Array.isArray(support)||
       !inRange(support.length,2,poses.length)||!support.every((s,i)=>known.has(s)&&(!i||support[i-1]<s)))throw weak();
    landmarks.add(index);
    const point=[0,1,2].map(i=>points.readFloatLE(15*index+4*i));
    const [a,b,z]=rows.map((row,i)=>dot(row,point)+t[i]);
    if(z<=1e-6)continue;
    const distance=Math.hypot(focal*a/z+width/2-x,focal*b/z+height/2-y);
    if(!inRange(distance,0,3))continue;
    // Multiple scales of a single keypoint cannot supply independent support.
    const key=Math.floor(x)+Math.floor(y)*(width+1);
    if(pixels.has(key))continue;
    pixels.add(key);
    errors.push(distance);
    for(const i of support)counts.set(i,(counts.get(i)??0)+1);
    cells[Math.min(2,Math.floor(3*y/height))*4+Math.min(3,Math.floor(4*x/width))]++;
    left=Math.min(x,left);right=Math.max(x,right);
    top=Math.min(y,top);bottom=Math.max(y,bottom);
  }
  const features=errors.length,sources=[...counts.values()].filter(n=>n>=3).length;
  if(features<20||features<observations.length*.25||sources<3||cells.filter(n=>n>=2).length<4||
     right-left<width*.25||bottom-top<height*.25)throw weak();
  const median=middle(errors.sort((a,b)=>a-b));
  const separations=poses.map(p=>Math.hypot(...center.map((x,i)=>x-p.center[i]))).sort((a,b)=>a-b);
  const nearby=separations[0]<=middle(separations)*.01;
  return {q,t,center,forward:rows[2],features,sources,cells,median,nearby};
}
