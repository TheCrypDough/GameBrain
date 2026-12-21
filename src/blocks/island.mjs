import {parts} from '../rooms/shell.mjs';
import {contains,degree} from '../rooms/geometry.mjs';
import {Volume} from './volume.mjs';
import {ink,noise} from './palette.mjs';
import {garden} from './garden.mjs';

function shape(part){
  if(part.shape==='floor'){
    const {points,base,height}=part;
    const xs=points.map(p=>p[0]),zs=points.map(p=>-p[1]);
    return {min:[Math.min(...xs),base,Math.min(...zs)],max:[Math.max(...xs),base+height,Math.max(...zs)],
      hit:(x,y,z)=>contains(points,x,-z),part};
  }
  const [px,py,pz]=part.xyz;
  const [rx,ry,rz]=part.rotation.map(v=>v*degree);
  const ax=Math.cos(rx),bx=Math.sin(rx),ay=Math.cos(ry),by=Math.sin(ry),az=Math.cos(rz),bz=Math.sin(rz);
  // Columns of the shell's YXZ rotation. The inverse is its transpose.
  const u=[ay*az+by*bx*bz,ax*bz,-by*az+ay*bx*bz];
  const v=[-ay*bz+by*bx*az,ax*az,by*bz+ay*bx*az];
  const t=[by*ax,-bx,ay*ax];
  const [a,b,c]=part.size.map(v=>v/2);
  const half=[0,1,2].map(i=>Math.abs(u[i])*a+Math.abs(v[i])*b+Math.abs(t[i])*c);
  function hit(x,y,z,cell){
    x-=px;y-=py;z-=pz;
    const p=u[0]*x+u[1]*y+u[2]*z,q=v[0]*x+v[1]*y+v[2]*z,r=t[0]*x+t[1]*y+t[2]*z;
    const e=cell*.51;
    if(part.shape==='ring')return Math.abs(r)<=e&&Math.abs(Math.hypot(p,q)-a*.96)<=e;
    if(Math.abs(q)>Math.max(b,e))return false;
    if(part.shape==='box')return Math.abs(p)<=Math.max(a,e)&&Math.abs(r)<=Math.max(c,e);
    const d=(p/Math.max(a,e))**2+(r/Math.max(c,e))**2;
    if(part.shape==='orb')return d+(q/Math.max(b,e))**2<=1;
    const h=Math.min(1,Math.max(0,.5+.5*q/b));
    return d<=(part.shape==='pot'?.7+.3*h:part.shape==='shade'?1-.64*h:1)**2;
  }
  return {min:part.xyz.map((p,i)=>p-half[i]),max:part.xyz.map((p,i)=>p+half[i]),hit,part};
}

export function buildIsland(plan){
  // Open roofs give a clean overhead view for play and building.
  const items=parts({...plan,floors:plan.floors.map(f=>({...f,roof:false}))},'full').map(shape);
  if(!items.length)throw new Error('Add a room or object first.');
  const axes=[0,1,2];
  const low=axes.map(i=>Math.min(...items.map(s=>s.min[i])));
  const high=axes.map(i=>Math.max(...items.map(s=>s.max[i])));
  const cell=Math.ceil(100*Math.max(.12,(high[0]-low[0])/86,(high[2]-low[2])/86,high[1]/68))/100;
  const side=i=>Math.max(52,Math.ceil((high[i]-low[i])/cell)+34);
  const nx=side(0),nz=side(2);
  const height=Math.max(44,Math.ceil(high[1]/cell)+24);
  const world=new Volume(nx,height,nz);
  const origin=[(high[0]+low[0]-nx*cell)/2,-12*cell,(high[2]+low[2]-nz*cell)/2];
  const ground=new Uint8Array(nx*nz);
  let work=0;
  for(const {min,max,part,hit} of items){
    const start=axes.map(i=>Math.max(0,Math.floor((min[i]-origin[i])/cell-.52)));
    const end=axes.map(i=>Math.min(world.size[i],Math.ceil((max[i]-origin[i])/cell+.52)));
    const floor=part.shape==='floor';
    const [a,b,c]=start,[d,e,f]=end;
    work+=(d-a)*(e-b)*(f-c)*(floor?part.points.length:1);
    if(work>18000000)throw new Error('Try a smaller set with fewer overlapping objects.');
    const material=ink[part.surface]??ink.stone;
    for(let z=c;z<f;z++)for(let x=a;x<d;x++){
      const east=origin[0]+cell*(x+.5),south=origin[2]+cell*(z+.5);
      if(floor){
        if(!hit(east,0,south))continue;
        world.set(x,11,z,material);ground[z*nx+x]=1;
        continue;
      }
      for(let y=Math.max(12,b);y<e;y++){
        if(!hit(east,origin[1]+cell*(y+.5),south,cell))continue;
        let value=material;
        if(value===ink.glass){
          // An open lattice keeps the interior visible in the cutaway.
          if(y%6&&(x+z)%7)continue;
        }
        if(value===ink.books)value=[ink.brick,ink.lime,ink.steel,ink.red,ink.brass][Math.floor(noise(x,y,z)*5)];
        world.set(x,y,z,value);
        ground[z*nx+x]=1;
      }
    }
  }
  garden(world,ground);
  return {world,origin,cell};
}
