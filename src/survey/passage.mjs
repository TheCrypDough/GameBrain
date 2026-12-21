import { registration } from './frame.mjs';

const revision=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
const opening=i=>Number.isInteger(i)&&i>=0&&i<384;

// Only this private layout format may carry references to two saved surveys.
// Floor measurements continue to describe exactly one original model.
export function layoutAnchor(value){
  const base=registration(value);
  if(value.pair===undefined)return base;
  const {primary,secondary,doorA,doorB,sideA,sideB}=value.pair??{};
  if(!revision(primary)||!revision(secondary)||primary===secondary||!opening(doorA)||!opening(doorB)||
    ![sideA,sideB].every(s=>s===1||s===-1))throw Error('Select both saved plans and their matching doors again.');
  return {...base,pair:{primary,secondary,doorA,doorB,sideA,sideB}};
}

// Convert an incoming survey directly to layout A. Coordinates are
// (east, height, -north). The inverse shift belongs in source units.
export function localFrame({origin,rows,scale,metric},{from,to,turn}){
  const t=turn*Math.PI/180,s=Math.sin(t),c=Math.cos(t);
  const [x,y,z]=rows;
  const axes=[x.map((v,i)=>c*v+s*z[i]),[...y],z.map((v,i)=>c*v-s*x[i])];
  const dx=to[0]-c*from[0]+s*from[1],dz=-to[1]+s*from[0]+c*from[1];
  return {rows:axes,scale,metric,origin:origin.map((v,i)=>v-(dx*axes[0][i]+dz*axes[2][i])/scale)};
}
