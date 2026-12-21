import { endianness } from 'node:os';
import { drawLimit } from './input.mjs';
import { lightRotation,writeLight } from './rotate-light.mjs';

function header(count,extra){
  const names=['x','y','z','nx','ny','nz','f_dc_0','f_dc_1','f_dc_2',
    ...Array.from({length:extra*3},(_,i)=>'f_rest_'+i),
    'opacity','scale_0','scale_1','scale_2','rot_0','rot_1','rot_2','rot_3'];
  return Buffer.from(['ply','format binary_little_endian 1.0','element vertex '+count,
    ...names.map(name=>'property float '+name),'end_header',''].join('\n'));
}

// Choose the largest quaternion component to avoid cancellation at half turns.
function rotation(m){
  const a=m[0][0],b=m[1][1],c=m[2][2],trace=a+b+c;
  const sizes=[1+2*a-trace,1+2*b-trace,1+2*c-trace,1+trace];
  const i=sizes.indexOf(Math.max(...sizes)),v=Math.sqrt(sizes[i])*.5;
  if(i===3)return [(m[2][1]-m[1][2])/(4*v),(m[0][2]-m[2][0])/(4*v),(m[1][0]-m[0][1])/(4*v),v];
  const j=(i+1)%3,k=(i+2)%3,q=[0,0,0,0];
  q[i]=v;q[j]=(m[j][i]+m[i][j])/(4*v);q[k]=(m[k][i]+m[i][k])/(4*v);
  q[3]=(m[k][j]-m[j][k])/(4*v);
  return q;
}

function select(model,frame,cut,primary){
  const {points}=model,{origin,rows,scale}=frame;
  const {x,z,nx,nz}=cut;
  const vertices=new Float64Array(points.length/14*3),indices=[];
  for(let i=0;i<points.length;i+=14){
    if(points[i+13]<.01)continue;
    const a=points[i]-origin[0],b=points[i+1]-origin[1],c=points[i+2]-origin[2];
    const at=indices.length*3;
    for(let k=0;k<3;k++){
      const r=rows[k];
      vertices[at+k]=(a*r[0]+b*r[1]+c*r[2])*scale;
    }
    const h=nx*(vertices[at]-x)+nz*(vertices[at+2]-z);
    if(primary?h>=-1e-6:h< -1e-6)indices.push(i);
  }
  if(!indices.length)throw Error('No visible points on this side.');
  return {indices,vertices,model,scale,orientation:rotation(rows),light:lightRotation(rows,model.degree)};
}

function write(side,limit,out,at,extra){
  const {indices,vertices,model,scale,orientation,light}=side;
  const {points:p,color,degree}=model,stride=3*(degree+1)**2;
  const [x,y,z,w]=orientation;
  for(let i=0;i<limit;i++){
    const j=Math.floor((i+.5)*indices.length/limit),k=indices[j],index=k/14*stride;
    for(let h=0;h<3;h++){
      out[at+h]=vertices[3*j+h];
      const channel=degree?color[index+h]:p[k+10+h];
      out[at+6+h]=(channel-.5)/.28209479177387814;
    }
    writeLight(light,color,index,out,at+9,extra);
    at+=9+3*extra;
    const alpha=Math.min(p[k+13],1-1e-8);
    out[at++]=Math.log(alpha/(1-alpha));
    for(let h=0;h<3;h++)out[at++]=Math.log(scale*p[k+3+h]);
    const a=p[k+6],b=p[k+7],c=p[k+8],d=p[k+9];
    out[at++]=w*d-x*a-y*b-z*c;
    out[at++]=w*a+x*d+y*c-z*b;
    out[at++]=w*b-x*c+y*d+z*a;
    out[at++]=w*c+x*b-y*a+z*d;
  }
  return at;
}

// Build fresh standard PLY bytes in (east, up, -north) metres. Never copy
// a source header or extra attributes. The divider tests each splat's centre,
// so wide footprints or reflected light can still show across the threshold.
export function combine(models,frames,cut){
  const [a,b]=models.map((m,i)=>select(m,frames[i],cut,i===0));
  const total=a.indices.length+b.indices.length;
  const count=Math.min(drawLimit,total);
  const first=Math.max(1,Math.min(count-1,Math.round(a.indices.length*count/total)));
  const kept=[first,count-first],degree=Math.max(...models.map(m=>m.degree));
  const extra=(degree+1)**2-1,rows=new Float32Array(count*(17+3*extra));
  const offset=write(a,first,rows,0,extra);
  write(b,count-first,rows,offset,extra);
  const packed=Buffer.from(rows.buffer);
  if(endianness()!=='LE')packed.swap32();
  return {kept,bytes:Buffer.concat([header(count,extra),packed])};
}
