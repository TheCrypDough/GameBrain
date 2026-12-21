export const axes={
  y:'Y up',ny:'Negative Y up',z:'Z up',nz:'Negative Z up',x:'X up',nx:'Negative X up'
};
// Rigid rotations only. Changing orientation must rotate the footprint axes
// as well as the centers, without mirroring the scene.
const matrix={y:[1,2,3],ny:[1,-2,-3],z:[1,3,-2],nz:[1,-3,2],x:[-2,1,3],nx:[2,-1,3]};
export function axisRows(axis){
  return matrix[axis].map(k=>[0,1,2].map(i=>Math.abs(k)===i+1?Math.sign(k):0));
}
function component(key,x,y,z){
  const n=Math.abs(key);
  return (key<0?-1:1)*(n===1?x:n===2?y:z);
}
export function alignment(o) {
  if(typeof o?.axis!=='string'||!Object.hasOwn(matrix,o.axis))
    throw new Error('Choose which direction is up in the capture.');
  if(!Number.isFinite(o.unit)||o.unit<.00001||o.unit>10000)
    throw new Error('Choose 0.00001 to 10,000 metres per source unit.');
  if(!Number.isFinite(o.lift)||Math.abs(o.lift)>10000)
    throw new Error('Keep the floor offset within 10,000 metres.');
  if(!Number.isSafeInteger(o.alpha)||o.alpha<0||o.alpha>80)
    throw new Error('Set the visibility cutoff from 0 to 80 percent.');
  return {axis:o.axis,unit:o.unit,lift:o.lift,alpha:o.alpha};
}
export const defaults={axis:'y',unit:1,lift:0,alpha:1};

export function extent(points,axis) {
  const basis=matrix[axis], start=[],end=[];
  for(const key of basis) {
    const array=new Float32Array(points.length/14);
    let n=0;
    for(let i=0;i<points.length;i+=14)if(points[i+13]>=.01)
      array[n++]=component(key,points[i],points[i+1],points[i+2]);
    if(!n)throw new Error('The source is empty.');
    const slice=array.subarray(0,n).sort();
    start.push(slice[Math.floor(n*.01)]);
    end.push(slice[n-1-Math.floor(n*.01)]);
  }
  return {start,end};
}
export function alignmentInfo({start,end},input){
  const {unit,lift}=alignment(input);
  const size=end.map((v,i)=>(v-start[i])*unit);
  if(Math.max(...size)>20000)throw new Error('Choose a smaller unit so the visible set fits within 20 km.');
  const center=[(start[0]+end[0])/2,start[1]-lift/unit,(start[2]+end[2])/2];
  return {size,center};
}
export function aligned(points,config,range) {
  const axis=alignment(config);
  const {size,center}=alignmentInfo(range??extent(points,axis.axis),axis);
  const rotation=matrix[axis.axis],scale=axis.unit;
  const data=new Float32Array(points.length/14*16);
  let at=0;
  function vec(x,y,z,a,rebase=false){
    for(let k=0;k<3;k++)data[at++]=(component(rotation[k],x,y,z)-(rebase?center[k]:0))*scale;
    data[at++]=a;
  }
  for(let i=0;i<points.length;i+=14){
    if(points[i+13]<axis.alpha/100)continue;
    vec(points[i],points[i+1],points[i+2],points[i+13],true);
    const x=points[i+6],y=points[i+7],z=points[i+8],w=points[i+9];
    const a=points[i+3],b=points[i+4],c=points[i+5];
    vec(a*(1-2*(y*y+z*z)),a*2*(x*y+w*z),a*2*(x*z-w*y),points[i+10]);
    vec(b*2*(x*y-w*z),b*(1-2*(x*x+z*z)),b*2*(y*z+x*w),points[i+11]);
    vec(c*2*(x*z+w*y),c*2*(y*z-x*w),c*(1-2*(x*x+y*y)),points[i+12]);
  }
  if(!at)throw new Error('Lower the cutoff to keep some visible points.');
  return {size,center,data:data.subarray(0,at)};
}
