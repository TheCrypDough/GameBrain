import { alignmentInfo,extent,defaults } from '../splats/align.mjs';
import { decode,drawLimit } from '../splats/input.mjs';
import { cameraPlan } from '../splats/plan.mjs';

export const maxImages=48;
export const totalLimit=320*1024*1024;
const inRange=(x,a,b)=>Number.isFinite(x)&&a<=x&&x<=b;
const int=(x,a,b)=>Number.isSafeInteger(x)&&inRange(x,a,b);
const vec=(q,n,limit=1.00001)=>Array.isArray(q)&&q.length===n&&q.every(v=>inRange(v,-limit,limit));
const invalid=()=>new Error('The camera solve could not be verified. Check the images and try again.');
const dist=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));

export function checkSettings(options){
  if(!int(options?.count,6,maxImages))throw new Error('Choose 6 to 48 different views of one continuous scene.');
  if(options.fov!==null&&!inRange(options.fov,25,100))throw new Error('Use a horizontal field of view of 25 to 100 degrees, or leave it empty.');
  if(options.baseline!==null&&!inRange(options.baseline,.1,2000))
    throw new Error('Enter the straight distance from first to last camera, 0.1 to 2,000 metres, or leave it empty.');
  return {count:options.count,baseline:options.baseline,fov:options.fov};
}

export function poseRows(q){
  const [w,x,y,z]=q;
  return [
    [1-2*(y*y+z*z),2*(x*y-w*z),2*(x*z+w*y)],
    [2*(x*y+w*z),1-2*(x*x+z*z),2*(y*z-w*x)],
    [2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)]
  ];
}

// Each pose is an OpenCV world-to-camera transform (quaternion WXYZ, translation).
// Recompute both the optical axis and centre before using a saved transform for training.
export function checkReport(data,options){
  checkSettings(options);
  const {width,height,focal,fov,eye,error,tracks,found,retained,poses}=data??{};
  if(!int(width,128,1280)||!int(height,128,1280)||!inRange(focal,30,3200)||!inRange(fov,24.99999,100.00001)||
    Math.abs(360*Math.atan2(width/2,focal)/Math.PI-fov)>1e-6||options.fov!==null&&Math.abs(options.fov-fov)>1e-6||
    !inRange(eye,.5,10000)||!inRange(error,0,3)||!inRange(tracks,2,options.count)||
    !int(found,80,5_000_000)||retained!==Math.min(found,drawLimit)||!Array.isArray(poses)||!int(poses.length,5,options.count))
    throw invalid();
  let previous=-1;
  const checked=poses.map(item=>{
    const {index,q,t,center,forward,features}=item??{};
    if(!int(index,previous+1,options.count-1)||!vec(q,4)||Math.abs(Math.hypot(...q)-1)>1e-6||
      !vec(t,3,60000)||!vec(center,3,19000)||center[1]<.5||center[1]>10000||
      !vec(forward,3)||!int(features,1,5_000_000))throw invalid();
    const rows=poseRows(q);
    if(dist(forward,rows[2])>1e-6||dist(t,rows.map(row=>-row.reduce((sum,v,i)=>sum+v*center[i],0)))>1e-5)
      throw invalid();
    previous=index;
    return {index,q,t,center,forward,features};
  });
  if(options.baseline!==null&&(checked[0].index!==0||checked.at(-1).index!==options.count-1||
     Math.abs(dist(checked[0].center,checked.at(-1).center)-options.baseline)>1e-5))throw invalid();
  return {width,height,focal,fov,eye,error,tracks,found,retained,poses:checked};
}

// 12 bytes of XYZ and 3 of sRGB per sparse point. Keep the actual triangulated
// sites. A small isotropic footprint just makes them visible during inspection.
const fields='x y z f_dc_0 f_dc_1 f_dc_2 opacity scale_0 scale_1 scale_2 rot_0 rot_1 rot_2 rot_3'.split(' ');
const sh0=.28209479177387814;
export function sparseCapture(data,report){
  if(!Buffer.isBuffer(data)||data.length!==report.retained*15)throw invalid();
  const head=Buffer.from(['ply','format binary_little_endian 1.0','comment GameBrain sparse camera check',
    'element vertex '+report.retained,...fields.map(key=>'property float '+key),'end_header',''].join('\n'));
  const body=Buffer.alloc(report.retained*fields.length*4);
  const center=report.poses[Math.floor(report.poses.length/2)].center;
  const scale=[];
  for(let i=0;i<data.length;i+=15){
    const d=dist(center,[data.readFloatLE(i),data.readFloatLE(i+4),data.readFloatLE(i+8)]);
    if(!inRange(d,0,1e7))throw invalid();
    scale.push(d);
  }
  const size=Math.log(Math.max(.00001,scale.sort((a,b)=>a-b)[Math.floor(scale.length/2)]*1.4/report.focal));
  for(let i=0,pos=0;i<data.length;i+=15,pos+=56){
    data.copy(body,pos,i,i+12);
    for(let c=0;c<3;c++){
      body.writeFloatLE((data[i+12+c]/255-.5)/sh0,pos+12+4*c);
      body.writeFloatLE(size,pos+28+4*c);
    }
    body.writeFloatLE(4,pos+24);
    body.writeFloatLE(1,pos+40);
  }
  return Buffer.concat([head,body]);
}

export function trainingPoints(ply,report){
  const {points,count}=decode(ply,'points.ply');
  if(count!==report.retained||count>drawLimit)throw invalid();
  const data=Buffer.alloc(count*15);
  for(let i=0;i<count;i++)for(let c=0;c<3;c++){
    data.writeFloatLE(points[i*14+c],15*i+c*4);
    data[15*i+12+c]=Math.round(points[14*i+10+c]*255);
  }
  return data;
}

// Start with the longest uninterrupted stretch in the chosen order. A missing
// frame or a large jump ends the stretch. Keep isolated views for inspection.
export function connected(poses){
  const distances=poses.slice(1).map((p,i)=>dist(poses[i].center,p.center)).sort((a,b)=>a-b);
  const limit=Math.max(.001,distances[Math.floor(distances.length/2)]*4);
  let run=[],best=[];
  for(const pose of poses){
    const last=run.at(-1);
    if(last&&(pose.index!==last.index+1||dist(pose.center,last.center)>limit))run=[];
    run.push(pose);
    if(run.length>best.length)best=run;
  }
  if(best.length<2)return [];
  const n=Math.min(8,best.length);
  return Array.from({length:n},(_,i)=>best[Math.round(i*(best.length-1)/(n-1))].index);
}

export function cameraMark({center:[x,y,z],forward:[a,b,c]},center,fov){
  return {east:x-center[0],north:center[2]-z,height:y,
    heading:(Math.atan2(a,-c)*180/Math.PI+360)%360,
    pitch:Math.asin(Math.max(-1,Math.min(1,b)))*180/Math.PI,fov};
}

export function frameCapture(ply,report,kind){
  const {points,count,degree}=decode(ply,'reconstruction.ply');
  if(kind==='reflective'&&(degree!==2||count>118000))throw invalid();
  if(count>drawLimit||count<80||kind==='coverage'&&count!==report.retained)throw invalid();
  const range=extent(points,'y');
  const scale={...defaults,lift:range.start[1]};
  const {center}=alignmentInfo(range,scale);
  const selected=connected(report.poses);
  const marks=report.poses.map(p=>({index:p.index,...cameraMark(p,center,report.fov)}));
  const stops=marks.filter(m=>selected.includes(m.index)).map(m=>({...m,
    heading:Math.round(m.heading),pitch:Math.round(Math.max(-85,Math.min(85,m.pitch))),
    fov:Math.round(m.fov),surface:'silent',seconds:Math.min(4,Math.floor(18/(selected.length-1)))}));
  const plan=stops.length<2?null:cameraPlan({name:kind==='coverage'?'Camera check':'Recovered camera path',
    stops,scale,motion:0,stride:.7,exposure:0});
  return {plan,count,scale,center,marks,selected};
}
