import {cameraBasis} from './renderer.mjs';

// Render a small overlap outside each 90° face. Bilinear samples at an
// edge can then stay on the same face. readPixels starts at the bottom.
const half=494/1024;
const field=360/Math.PI*Math.atan(1/(2*half));
const minus=v=>v.map(n=>-n);
export function views(pose){
  const {eye,right:x,up:y,forward:z}=cameraBasis(pose);
  return [
    [z,x,y],[x,minus(z),y],[minus(z),minus(x),y],[minus(x),z,y],
    [y,x,minus(z)],[minus(y),x,z]
  ].map(([forward,right,up])=>({eye,right,up,forward}));
}

export function unwrap(faces,{data,width,height},edge){
  const focal=half*edge;
  // Project the sphere in the exact basis of the selected camera frame.
  // +x is camera right, +y up, +z forward. The seam is behind the lens.
  const sine=new Float64Array(width),cosine=new Float64Array(width);
  for(let i=0;i<width;i++){
    const a=((i+.5)/width-.5)*2*Math.PI;
    sine[i]=Math.sin(a);cosine[i]=Math.cos(a);
  }
  let offset=0;
  for(let j=0;j<height;j++){
    const a=(.5-(j+.5)/height)*Math.PI,y=Math.sin(a),c=Math.cos(a);
    for(let i=0;i<width;i++){
      const x=sine[i]*c,z=cosine[i]*c;
      const depth=Math.max(Math.abs(x),Math.abs(y),Math.abs(z));
      let side,h,v=y;
      if(depth===Math.abs(z)){
        side=z>0?0:2;h=z>0?x:-x;
      }else if(depth===Math.abs(x)){
        side=x>0?1:3;h=x>0?-z:z;
      }else{
        side=y>0?4:5;h=x;v=y>0?-z:z;
      }
      const f=faces[side],u=(edge-1)/2+focal*h/depth,t=(edge-1)/2+focal*v/depth;
      const left=Math.floor(u),bottom=Math.floor(t),dx=u-left,dy=t-bottom;
      let k=(bottom*edge+left)*4;
      for(let channel=0;channel<3;channel++,k++){
        data[offset++]=(f[k]*(1-dx)+f[k+4]*dx)*(1-dy)
          +(f[k+edge*4]*(1-dx)+f[k+edge*4+4]*dx)*dy;
      }
      data[offset++]=255;
    }
  }
}

export function panorama(camera,plane,pose,out){
  const gl=plane.getContext('webgl2'),edge=plane.width;
  const faces=views(pose).map(basis=>{
    camera.draw({...pose,fov:field},basis);
    const pixels=new Uint8Array(edge*edge*4);
    gl.readPixels(0,0,edge,edge,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Cannot read the camera.');
    return pixels;
  });
  const ctx=out.getContext('2d'),frame=ctx.createImageData(out.width,out.height);
  unwrap(faces,frame,edge);
  ctx.putImageData(frame,0,0);
  return out;
}
