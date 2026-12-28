import {foliageGround,plantTile} from '../environment-plants.mjs';

// Same signed coordinates, unsigned lattice and noise bands as terrain-raster.py.
const curve=t=>t*t*t*(t*(t*6-15)+10);
const mix=(a,b,t)=>(1-t)*a+t*b;
const clip=v=>Math.max(-1,Math.min(1,v));
function lattice(x,y,seed){
  const bits=Math.imul(x,374761393)^Math.imul(y,668265263)^seed;
  const result=Math.imul(bits^(bits>>>13),1274126177);
  return ((result^(result>>>16))>>>0)/2147483647.5-1;
}
function noise(x,y,seed){
  const i=Math.floor(x),j=Math.floor(y),u=curve(x-i),v=curve(y-j);
  return mix(mix(lattice(i,j,seed),lattice(i+1,j,seed),u),
    mix(lattice(i,j+1,seed),lattice(i+1,j+1,seed),u),v);
}
function elevation(g,east,north){
  const x=east/g.scaleMeters,y=north/g.scaleMeters;
  const broad=noise(x,y,g.seed),fine=noise(2*x,2*y,g.seed^0x9e3779b9),detail=noise(4*x,4*y,g.seed^0x85ebca6b);
  const rolling=0.67*broad+0.23*fine+0.10*detail;
  let shape=rolling;
  if(g.landform==='coast')shape=0.74*clip(y*1.5+broad*0.9)+0.26*rolling;
  if(g.landform==='mountains'){
    const ridge=2*(1-Math.min(1,Math.abs(broad+0.24*fine)))**2-1;
    shape=0.84*ridge+0.16*detail;
  }
  return g.baseElevationMeters+g.reliefMeters*clip(shape);
}
function even(v){
  const rounded=Math.round(v);
  return v===rounded-0.5&&rounded%2?rounded-1:rounded;
}

export function createGrid({generator,span,samples,west,south}){
  const edge=samples-1,step=span/edge,north=south+span;
  const min=generator.baseElevationMeters-generator.reliefMeters,max=min+generator.reliefMeters*2;
  const units=(max-min)/65535;
  const codes=new Uint16Array(samples*samples),heights=new Float64Array(codes.length);
  for(let r=0,i=0;r<samples;r++){
    for(let c=0;c<samples;c++,i++){
      const h=elevation(generator,west+c*step,north-r*step);
      codes[i]=even((h-min)/units);
      heights[i]=min+units*codes[i];
    }
  }
  function quad(x,y,grade){
    const c=Math.min(edge,Math.max(0,(x-west)/step)),r=Math.min(edge,Math.max(0,(north-y)/step));
    const left=Math.min(edge-1,Math.floor(c)),top=Math.min(edge-1,Math.floor(r));
    const i=top*samples+left;
    const a=heights[i],b=heights[i+1],d=heights[i+samples],e=heights[i+samples+1];
    return grade?foliageGround(a,b,d,e,step,units):mix(mix(a,b,c-left),mix(d,e,c-left),r-top);
  }
  const grid={westMeters:west,southMeters:south,eastMeters:west+span,northMeters:north};
  const height=(x,y)=>quad(x,y,false),ground=(x,y)=>quad(x,y,true);
  return {min,max,samples,step,codes,heights,grid,height,ground,beyond:(x,y)=>elevation(generator,x,y)};
}

export function landscapePlants(terrain,{water,woodland,profile}){
  if(!woodland)return [];
  return plantTile({receipt:{grid:terrain.grid},samples:terrain},water,profile.seed,[],null,()=>false);
}
