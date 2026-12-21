import {chunkSize as span} from './volume.mjs';
import {noise,palette} from './palette.mjs';

// Reserve one bounded scratch buffer. Only exposed faces survive a rebuild.
const max=6*span**3;
const positions=new Uint8Array(max*12),normals=new Int8Array(max*12);
const colors=new Uint8Array(max*12),indices=new Uint32Array(max*6);
const rgb=palette.map(v=>[v>>16,(v>>8)&255,v&255].map(n=>{
  const x=n/255;
  return 255*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
}));
const directions=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const du=[0,1,1,0],dv=[0,0,1,1];
const dim=[1,.86,.71,.55];
const split=[[0,1,2,0,2,3],[0,1,3,1,2,3]];
const light=new Float32Array(4);

// Face normals point outward. Outside corner neighbors determine vertex
// shade and the choice of quad diagonal, including across a chunk seam.
export function surface(w,key){
  const a=(key%8)*span,b=(key>>3&7)*span,c=(key>>6)*span;
  const x1=Math.min(w.nx,a+span),y1=Math.min(w.ny,b+span),z1=Math.min(w.nz,c+span);
  let count=0;
  for(let z=c;z<z1;z++)for(let y=b;y<y1;y++)for(let x=a;x<x1;x++){
    const color=w.get(x,y,z);
    if(!color)continue;
    const base=rgb[color];
    const tint=.87+noise(x,y,z)*.16;
    for(let f=0;f<6;f++){
      const n=directions[f],ox=x+n[0],oy=y+n[1],oz=z+n[2];
      if(w.get(ox,oy,oz))continue;
      const axis=f>>1;
      const u=directions[((axis+1+(f&1))%3)*2],v=directions[((axis+2-(f&1))%3)*2];
      const ox0=x+Math.max(n[0],0),oy0=y+Math.max(n[1],0),oz0=z+Math.max(n[2],0);
      const begin=count*4;
      for(let i=0;i<4;i++){
        const ii=(begin+i)*3;
        const su=du[i]*2-1,sv=dv[i]*2-1;
        const sx=ox+su*u[0],sy=oy+su*u[1],sz=oz+su*u[2];
        const side1=w.get(sx,sy,sz),side2=w.get(ox+sv*v[0],oy+sv*v[1],oz+sv*v[2]);
        const corner=w.get(sx+sv*v[0],sy+sv*v[1],sz+sv*v[2]);
        const shade=light[i]=tint*dim[side1&&side2?3:Number(!!side1)+Number(!!side2)+Number(!!corner)];
        positions[ii]=ox0+u[0]*du[i]+v[0]*dv[i];
        positions[ii+1]=oy0+u[1]*du[i]+v[1]*dv[i];
        positions[ii+2]=oz0+u[2]*du[i]+v[2]*dv[i];
        for(let j=0;j<3;j++){
          normals[ii+j]=n[j];
          colors[ii+j]=Math.min(255,Math.round(base[j]*shade));
        }
      }
      const quad=split[Number(light[0]+light[2]>light[1]+light[3])];
      for(let i=0;i<6;i++)indices[count*6+i]=begin+quad[i];
      count++;
    }
  }
  return {count,position:positions.slice(0,count*12),normal:normals.slice(0,count*12),
    color:colors.slice(0,count*12),index:indices.slice(0,count*6)};
}
