import {createHash} from 'node:crypto';
import {axisRows} from './align.mjs';
import {preview} from './plan.mjs';

// Bake just the editor sample, with no source header or geographic centre.
// Keep rotations and directional color in capture space. Blender applies
// the axis change to the whole object, including the ellipsoids and light.
export function scanSample({points,degree=0,color},take){
  const {plan:{scale},report:{center,visible},renderer}=take;
  const bands=renderer===3?degree:0;
  const basis=axisRows(scale.axis);
  const origin=[0,1,2].map(k=>basis.reduce((n,row,j)=>n+row[k]*center[j],0));
  const terms=(bands+1)**2;
  if(renderer===3&&(![1,2,3].includes(bands)||color?.length!==points.length/14*3*terms))
    throw Error('Check the color channels.');
  const keys=['x','y','z','nx','ny','nz','f_dc_0','f_dc_1','f_dc_2',
    ...Array.from({length:(terms-1)*3},(_,i)=>'f_rest_'+i),
    'opacity','scale_0','scale_1','scale_2','rot_0','rot_1','rot_2','rot_3'];
  const header=Buffer.from(['ply','format binary_little_endian 1.0','element vertex '+visible,
    ...keys.map(k=>'property float '+k),'end_header',''].join('\n'),'ascii');
  const ply=Buffer.alloc(header.length+visible*4*keys.length);
  header.copy(ply);
  let at=header.length;
  const put=v=>{at=ply.writeFloatLE(v,at);};
  for(let i=0,base=0;i<points.length;i+=14,base+=terms*3){
    const alpha=points[i+13];
    if(alpha<scale.alpha/100)continue;
    for(let k=0;k<3;k++)put(points[i+k]-origin[k]);
    at+=12;
    for(let k=0;k<3;k++)put(((bands?color[base+k]:points[i+10+k])-.5)/.28209479177387814);
    for(let k=0;k<3;k++)for(let j=1;j<terms;j++)put(color[base+j*3+k]);
    // Finite log odds for fully transparent and opaque samples.
    put(alpha===0?-80:alpha===1?80:Math.log(alpha/(1-alpha)));
    for(let k=0;k<3;k++)put(Math.log(points[i+3+k]));
    put(points[i+9]);
    for(let k=0;k<3;k++)put(points[i+6+k]);
  }
  if(at!==ply.length)throw Error('Check the selected capture and visibility cutoff.');
  return {ply,scan:{count:visible,rows:basis,origin:[0,0,0],scale:scale.unit}};
}

export function cameraMatch(take){
  return createHash('sha256').update(JSON.stringify(['camera stops 1',take.id,take.digest])).digest('hex');
}
export function scanCamera(take){
  const {images,stops,contacts}=preview(take.plan);
  const frames=images.map(({east,north,up,pitch,heading,fov})=>{
    const d=heading*Math.PI/180,b=pitch*Math.PI/180;
    return {eye:[east,up,-north],forward:[Math.cos(b)*Math.sin(d),Math.sin(b),-Math.cos(b)*Math.cos(d)],horizontalFov:fov};
  });
  return {film:{frames,fps:24},stops,contacts,exposure:take.plan.exposure,match:cameraMatch(take)};
}
