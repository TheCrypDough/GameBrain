// The room stores horizontal FOV, heading clockwise from north and metres.
// Bloodshot fits a vertical FOV and a Y-up camera looking down negative Z.
const rad=Math.PI/180;
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
const triple=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const small=x=>Number(x.toFixed(6));
const need=(value,tip)=>{if(!value)throw Error(tip);};
const invalid='Choose a view inside this layout and try the matching points again.';
const spread='Choose details across the picture at different heights, with at least one in front of the others.';

export function screenPoint(camera,xyz,[w,h]){
  const tilt=camera.pitch*rad,angle=camera.heading*rad;
  const x=xyz[0]-camera.east,y=xyz[1]-camera.height,z=xyz[2]+camera.north;
  const side=x*Math.cos(angle)+z*Math.sin(angle),front=x*Math.sin(angle)-z*Math.cos(angle);
  const up=y*Math.cos(tilt)-front*Math.sin(tilt),depth=front*Math.cos(tilt)+y*Math.sin(tilt);
  if(depth<.04)return;
  const unit=w/(2*Math.tan(camera.fov*rad/2)*depth);
  return [w/2+side*unit,h/2-up*unit];
}

const delta=(a,b)=>a.map((x,i)=>x-b[i]);
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0);
const longest=list=>list.reduce((a,b)=>dot(a,a)>dot(b,b)?a:b);

function distribution(points,w,h){
  const span=list=>Math.max(...list)-Math.min(...list);
  need(span(points.map(p=>p[3]))>=w*.2&&span(points.map(p=>p[4]))>=h*.16,spread);
  // Avoid solving from a single flat wall or a row of almost collinear taps.
  const vectors=points.map(p=>delta(p.slice(0,3),points[0]));
  const line=longest(vectors);
  const normal=longest(vectors.map(v=>cross(line,v)));
  const length=Math.hypot(...normal);
  need(length>.002&&vectors.some(v=>Math.abs(dot(v,normal))>length*.02),spread);
  for(let i=0;i<points.length;i++)for(let j=0;j<i;j++){
    const d=delta(points[i],points[j]);
    need(Math.hypot(...d.slice(0,3))>.005&&Math.hypot(d[3],d[4])>2,
      'Use a different landmark for each pair. Two marks are on the same detail.');
  }
}

export function matchInput(camera,size,pairs,locked){
  const {east,height,north,heading,pitch,fov}=camera;
  // The final mark is independent. Its coordinates never go to the solver.
  return {view:[east,height,north,heading,pitch,fov],size,locked,points:pairs.slice(0,-1)};
}

export function matchingArgs(input){
  need(input&&typeof input==='object'&&Object.keys(input).sort().join(',')==='locked,points,size,view',invalid);
  const {view,size,locked,points}=input;
  need(Array.isArray(view)&&view.length===6&&view.every(Number.isFinite)&&typeof locked==='boolean',invalid);
  const [east,height,north,heading,pitch,fov]=view;
  need(Math.abs(east)<=500&&Math.abs(north)<=500&&height>=.4&&height<=5&&Math.abs(heading)<=360&&
    Math.abs(pitch)<=85&&fov>=25&&fov<=105,invalid);
  need(Array.isArray(size)&&size.length===2&&size.every(n=>Number.isInteger(n)&&n>=240&&n<=1280),invalid);
  const [w,h]=size;
  need(w/h>=.5&&w/h<=3,invalid);
  need(Array.isArray(points)&&points.length>=6&&points.length<=11,'Use 7 to 12 pairs. The last is a separate check.');
  for(const point of points){
    need(Array.isArray(point)&&point.length===5&&point.every(Number.isFinite),invalid);
    const [x,y,z,u,v]=point;
    need(Math.abs(x)<=600&&Math.abs(y)<=60&&Math.abs(z)<=600&&u>=0&&u<=w&&v>=0&&v<=h,invalid);
    const src=screenPoint({east,height,north,heading,pitch,fov},point,size);
    need(src&&src[0]>=-1&&src[0]<=w+1&&src[1]>=-1&&src[1]<=h+1,invalid);
  }
  distribution(points,w,h);
  const eye=[east,height,-north],a=heading*rad,t=pitch*rad;
  const look=[Math.sin(a)*Math.cos(t),Math.sin(t),-Math.cos(a)*Math.cos(t)];
  const target=look.map((v,i)=>eye[i]+v*4);
  const vertical=2*Math.atan(Math.tan(fov*rad/2)*h/w)/rad;
  const list=data=>data.map(v=>v.toFixed(6)).join(',');
  const marks=points.map(row=>list(row.slice(0,3))+':'+list(row.slice(3))).join(';');
  return ['measure','fit','--size',w+'x'+h,'--fov',vertical.toFixed(6),'--init-eye',list(eye),
    '--init-target',list(target),'--points',marks,...(locked?['--lock-fov']:[]),'--json'];
}

export function matchedCamera(report,{size,view,locked,points}){
  const {eye,target,fov_y_deg:angle}=report??{};
  const retry='No usable camera found. Walk closer to the reference angle and recheck the pairs.';
  need(triple(eye)&&triple(target)&&Number.isFinite(angle)&&angle>0&&angle<179,retry);
  const [x,y,z]=delta(target,eye),[w,h]=size;
  const horizontal=2*Math.atan(Math.tan(angle*rad/2)*w/h)/rad;
  const pitch=Math.atan2(y,Math.hypot(x,z))/rad;
  need(Math.hypot(x,y,z)>.001&&Math.abs(eye[0])<=500&&Math.abs(eye[2])<=500&&eye[1]>=.39999&&eye[1]<=5.00001&&
    Math.abs(pitch)<=85.001&&horizontal>=24.999&&horizontal<=105.001&&(!locked||Math.abs(horizontal-view[5])<.001),retry);
  const photo={east:small(eye[0]),height:clamp(small(eye[1]),.4,5),north:-small(eye[2]),
    heading:small(Math.atan2(x,-z)/rad),pitch:clamp(small(pitch),-85,85),
    fov:locked?view[5]:clamp(small(horizontal),25,105)};
  need(points.every(p=>screenPoint(photo,p,size)),retry);
  return photo;
}

export function cameraReading(camera,pairs,size){
  const misses=pairs.map(point=>{
    const hit=screenPoint(camera,point,size);
    return hit?Math.hypot(hit[0]-point[3],hit[1]-point[4]):Infinity;
  });
  const training=misses.slice(0,-1),check=misses.at(-1);
  const rms=Math.sqrt(training.reduce((s,m)=>s+m*m,0)/training.length);
  const longest=Math.max(...misses),worst=misses.indexOf(longest);
  // A framing aid at the displayed gate, never a claim about true dimensions.
  return {rms,check,worst,misses,usable:rms<=Math.hypot(...size)*.02&&longest<=Math.hypot(...size)*.045};
}
