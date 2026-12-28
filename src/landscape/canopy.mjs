import * as T from '../cast/three.module.js';
import {habitat} from './surfaces.mjs';

const rgb=hex=>hex.match(/../g).map(v=>parseInt(v,16)/255);
const lerp=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k);
const snow=[.92,.96,1],bark=[.34,.23,.19];

// Build once per planting. Every crown keeps its root, species, height and
// heading from the shared plant tile. Player clearances use those same roots.
export function canopy(plants,surface){
  const paints=habitat[surface].slice(5,9).map(rgb);
  const frozen=surface==='alpine',arid=surface==='mesa',luminous=surface==='lunar';
  const cap=plants.length*444;
  const positions=new Float32Array(cap*3),colors=new Float32Array(cap*3);
  const roots=new Float32Array(cap*2),flex=new Float32Array(cap);
  const leaf=new T.IcosahedronGeometry(1);
  const branch=new T.CylinderGeometry(.52,1,1,6,1,true).toNonIndexed();
  let count=0;
  for(const [kind,x,z,y,h,r] of plants){
    const tone=.5+.5*Math.sin(r*3),twist=Math.cos(r*2)*.045;
    const light=.93+Math.sin(r)*.11;
    const crown=lerp(paints[2],paints[3],tone);
    function point(a,b,c,color,exposure){
      const index=count++;
      const brightness=exposure*light;
      positions[index*3]=x+a*h;positions[index*3+1]=y+b*h;positions[index*3+2]=-z+c*h;
      roots[index*2]=x;roots[index*2+1]=z;
      flex[index]=h*Math.max(0,b)**2;
      for(let i=0;i<3;i++)colors[index*3+i]=color[i]*brightness;
    }
    function limb(bottom,top,a,c,size){
      const p=branch.attributes.position;
      const trunk=luminous?paints[0]:bark;
      for(let i=0;i<p.count;i++){
        const t=p.getY(i)+.5,b=bottom+(top-bottom)*t;
        point(p.getX(i)*size+a*t+twist*b,b,p.getZ(i)*size+c*t,trunk,.74+.32*t);
      }
    }
    function clump(a,b,c,w,d,tint,angle){
      const p=leaf.attributes.position;
      const sin=Math.sin(angle),cos=Math.cos(angle);
      for(let i=0;i<p.count;i++){
        const dx=p.getX(i),dz=p.getZ(i),up=p.getY(i);
        const radius=w*(1+.19*Math.sin(dx*8+dz*4+up*3+angle));
        const color=frozen?lerp(tint,snow,Math.max(0,.24+.93*up)):tint;
        point(a+twist*b+radius*(cos*dx-sin*dz),b+up*d,c+radius*(sin*dx+cos*dz),color,.96+.28*up);
      }
    }
    if(kind===0&&!arid){
      limb(-.02,.91,0,0,.024);
      // Five flared, irregular whorls. The lower skirt and the upward
      // face meet at the same points even on the closing triangle.
      for(let k=0;k<5;k++){
        const level=.22+k*.136+.03*tone;
        const wide=(.255-k*.037)*(.87+.19*tone),top=Math.min(1,level+.32);
        const tips=Array.from({length:12},(_,i)=>{
          const angle=r+k*2.38+i*Math.PI/6;
          const radius=wide*(i%2?.62:.99+.13*Math.sin(i*4.3+r));
          return [Math.cos(angle)*radius+twist*level,level+(i%2?.05:-.025)+.026*Math.sin(i+r),Math.sin(angle)*radius];
        });
        const tint=lerp(paints[0],paints[1],.14*k+.28*tone);
        const peak=frozen?lerp(tint,snow,.88):tint;
        for(let i=0;i<12;i++){
          const a=tips[i],c=tips[(i+1)%12];
          point(twist*top,top,0,peak,1.14);
          point(...c,tint,.96);point(...a,tint,.87);
          point(twist*level,level+.05,0,tint,.58);
          point(...a,tint,.72);point(...c,tint,.72);
        }
      }
    }else if(kind===2){
      for(let i=0;i<3;i++){
        const angle=r+i*2.094;
        clump(Math.cos(angle)*.28,.36+i*.08,Math.sin(angle)*.28,.4,.46,
          lerp(paints[1],crown,.4+i*.28),angle);
      }
    }else{
      limb(-.02,.78,0,0,.036);
      const base=arid?.63:.34;
      for(let i=0;i<3;i++){
        const angle=r+i*2.094,a=Math.cos(angle)*.2,c=Math.sin(angle)*.2;
        const level=(arid?.76:.56)+i*.082;
        limb(base,level,a,c,.018);
        clump(a,level,c,arid?.24:.21,arid?.108:.23,
          lerp(paints[2],crown,.55+i*.18),angle);
      }
      clump(0,.77,0,.265,arid?.14:.22,crown,r);
      clump(-twist,.89,twist,.188,arid?.105:.155,lerp(crown,paints[3],.42),r+2);
    }
  }
  leaf.dispose();branch.dispose();
  const geometry=new T.BufferGeometry();
  function add(key,values,size){
    geometry.setAttribute(key,new T.BufferAttribute(values.subarray(0,count*size),size));
  }
  add('position',positions,3);add('color',colors,3);
  add('reach',flex,1);add('root',roots,2);
  geometry.computeVertexNormals();
  return geometry;
}
