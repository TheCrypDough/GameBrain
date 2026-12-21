import { axisRows } from './align.mjs';

const unreadable=()=>new Error('Check the capture, its Library pin and its Gaussian color channels.');

export async function receive(response){
  if(!response.ok||response.headers.get('content-type')!=='application/octet-stream')throw unreadable();
  const degree=Number(response.headers.get('X-Harmonics'));
  const count=Number(response.headers.get('X-Count')),samples=Math.min(count,120000);
  const directional=response.headers.get('X-Directional')==='yes';
  if(![0,1,2,3].includes(degree)||!Number.isSafeInteger(count)||count<1||count>1500000||degree&&!directional)
    throw unreadable();
  const stride=degree?3*(degree+1)**2:0;
  const body=await response.arrayBuffer();
  if(body.byteLength!==samples*(14+stride)*4)throw unreadable();
  const points=new Float32Array(body,0,samples*14);
  const color=degree?new Float32Array(body,points.byteLength):undefined;
  return {points,count,directional,degree,color};
}

// The angle is evaluated in the original PLY axes. In column-major WebGL,
// the flattened rows give the inverse rotation from the displayed space.
// Use exactly the same opacity predicate and sample order as aligned().
export function lighting({points,degree,color},config,rows=axisRows(config.axis)){
  if(!degree)return null;
  const step=3*(degree+1)**2;
  if(![1,2,3].includes(degree)||color?.length!==points.length/14*step)throw unreadable();
  const output=new Float32Array(color.length);
  let n=0;
  for(let p=13,i=0;p<points.length;p+=14,i+=step){
    if(points[p]<config.alpha/100)continue;
    output.set(color.subarray(i,i+step),n);
    n+=step;
  }
  return {degree,axes:rows.flat(),values:output.subarray(0,n)};
}
