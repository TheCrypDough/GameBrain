import { cameraBasis } from '../splats/renderer.mjs';
import { matchedBasis } from '../reconstruction/compare.mjs';
import { toLocal } from './frame.mjs';
import { columns,rows } from './retakes.mjs';

// In the two-model case the survey has already been moved into the
// combined floor frame. Roll matters when a recovered camera is tilted.
export function profiles(report,frame){
  const rotate=a=>frame.rows.map(r=>r[0]*a[0]+r[1]*a[1]+r[2]*a[2]);
  const {width,height,focal}=report;
  return report.poses.map(p=>{
    const {east,north,height:h}=toLocal(frame,p.center);
    const {right,up,forward}=matchedBasis(p,{east,north,height:h});
    return {eye:[east,h,-north],right:rotate(right),up:rotate(up),forward:rotate(forward),
      fx:focal/width,fy:focal/height};
  });
}

// Compare rays at sample points, not just camera centres. The viewfinder
// uses the same 16:9 horizontal lens as a location movie. Each of its
// 108 cells chooses a front point closest to the centre of a 4×4 patch.
const sw=columns*4,sh=rows*4;
const patch=[5,6,9,10,1,2,4,7,8,11,13,14,0,3,12,15].map(i=>i%4+(i>>2)*sw);
const close=Math.cos(25*Math.PI/180),apart=Math.cos(3*Math.PI/180);

function buffer(data,camera,width,height,start,stop,indices){
  const {eye:[a,b,c],forward:f,right:r,up:u,fx,fy}=camera;
  const depth=new Float32Array(width*height);
  depth.fill(Infinity);
  if(indices)indices.fill(-1);
  for(let i=start;i<stop;i+=16){
    if(data[i+3]<.08)continue;
    const x=data[i]-a,y=data[i+1]-b,z=data[i+2]-c;
    const d=x*f[0]+y*f[1]+z*f[2];
    if(d<=.035)continue;
    const px=.5+fx*(x*r[0]+y*r[1]+z*r[2])/d;
    if(px<0||px>=1)continue;
    const py=.5-fy*(x*u[0]+y*u[1]+z*u[2])/d;
    if(py<0||py>=1)continue;
    const j=Math.floor(py*height)*width+Math.floor(px*width);
    if(d<depth[j]){
      depth[j]=d;
      if(indices)indices[j]=i;
    }
  }
  return depth;
}

function references(data,list,start,stop){
  const width=160;
  return list.map(c=>{
    const height=Math.min(240,Math.max(40,Math.round(width*c.fx/c.fy)));
    return {...c,width,height,depth:buffer(data,c,width,height,start,stop)};
  });
}

function support(cameras,data,index,eye,rays){
  const x=data[index],y=data[index+1],z=data[index+2];
  const dx=x-eye[0],dy=y-eye[1],dz=z-eye[2];
  const dist=Math.sqrt(dx*dx+dy*dy+dz*dz);
  let count=0;
  for(const cam of cameras){
    const {eye:e,forward:f,right:r,up:u,width,height,fx,fy}=cam;
    const a=x-e[0],b=y-e[1],c=z-e[2],d=a*f[0]+b*f[1]+c*f[2];
    if(d<=.035)continue;
    const px=.5+fx*(a*r[0]+b*r[1]+c*r[2])/d,py=.5-fy*(a*u[0]+b*u[1]+c*u[2])/d;
    if(px<0||px>=1||py<0||py>=1)continue;
    if(d>cam.depth[Math.floor(py*height)*width+Math.floor(px*width)]*1.03)continue;
    const length=Math.sqrt(a*a+b*b+c*c);
    if(a*dx+b*dy+c*dz<close*length*dist)continue;
    for(let i=0;i<count;i+=3)
      if(a*rays[i]+b*rays[i+1]+c*rays[i+2]<=apart*length)return 2;
    rays[count++]=a/length;rays[count++]=b/length;rays[count++]=c/length;
  }
  return count?1:0;
}

export function probe(data,cameras,first=data.length/16){
  const split=first*16;
  const views=cameras.map(list=>references(data,list,0,data.length));
  const rays=new Float64Array(48*3),indices=new Int32Array(sw*sh);
  return pose=>{
    const camera=cameraBasis({...pose,up:pose.height});
    const fx=.5/Math.tan(pose.fov*Math.PI/360);
    buffer(data,{...camera,fx,fy:fx*16/9},sw,sh,0,data.length,indices);
    let cells='';
    for(let j=0;j<rows;j++)for(let k=0;k<columns;k++){
      const start=j*4*sw+k*4;
      let point=-1;
      for(const offset of patch){
        point=indices[start+offset];
        if(point>=0)break;
      }
      cells+=point<0?'-':String(support(views[point<split?0:1],data,point,camera.eye,rays));
    }
    return cells;
  };
}
