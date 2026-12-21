import {palette} from './palette.mjs';

export const chunkSize=16;
const s=chunkSize;
const clamp=(n,max)=>Math.min(max-1,Math.max(0,n));
const int=Number.isInteger;
const invalid=()=>{throw new Error('Open a complete block save from this workshop.');};

export class Volume{
  constructor(nx,ny,nz){
    if(![nx,ny,nz].every(v=>int(v)&&v>0&&v<=128)||ny>96)invalid();
    this.size=[nx,ny,nz];
    this.nx=nx;this.ny=ny;this.nz=nz;
    this.data=new Uint8Array(nx*ny*nz);
    this.dirty=new Set();
  }
  inside(x,y,z){return x>=0&&x<this.nx&&y>=0&&y<this.ny&&z>=0&&z<this.nz;}
  index(x,y,z){return x+this.nx*(y+z*this.ny);}
  get(x,y,z){return this.inside(x,y,z)?this.data[this.index(x,y,z)]:0;}
  pos(i){return [i%this.nx,Math.floor(i/this.nx)%this.ny,Math.floor(i/(this.nx*this.ny))];}
  // Surface shading uses diagonal neighbors too. Mark at most eight chunks.
  set(x,y,z,value){
    if(!this.inside(x,y,z))return false;
    const i=this.index(x,y,z);
    if(this.data[i]===value)return false;
    this.data[i]=value;
    const x1=clamp(x+1,this.nx)>>4,y1=clamp(y+1,this.ny)>>4,z1=clamp(z+1,this.nz)>>4;
    for(let k=clamp(z-1,this.nz)>>4;k<=z1;k++)
      for(let j=clamp(y-1,this.ny)>>4;j<=y1;j++)
        for(let h=clamp(x-1,this.nx)>>4;h<=x1;h++)this.dirty.add(h+8*j+64*k);
    return true;
  }
  put(i,value){this.set(...this.pos(i),value);}
  all(){
    for(let z=0;z<this.nz;z+=s)for(let y=0;y<this.ny;y+=s)for(let x=0;x<this.nx;x+=s)
      this.dirty.add((x>>4)+(y>>4)*8+(z>>4)*64);
  }
  takeDirty(){
    const keys=[...this.dirty];
    this.dirty.clear();
    return keys;
  }
  clone(){
    const v=new Volume(...this.size);
    v.data.set(this.data);
    v.all();
    return v;
  }
}

export function snapshot(volume){
  const {size,data}=volume,runs=[];
  for(let i=0;i<data.length;){
    let end=i+1;
    while(data[end]===data[i])end++;
    runs.push(end-i,data[i]);
    i=end;
  }
  return {size:[...size],runs};
}

export function restore(saved){
  const size=saved?.size,runs=saved?.runs;
  if(!Array.isArray(size)||size.length!==3||!Array.isArray(runs)||runs.length%2)invalid();
  const world=new Volume(...size);
  let end=0;
  for(let i=0;i<runs.length;i+=2){
    const n=runs[i],v=runs[i+1];
    if(!int(n)||n<1||!int(v)||v<0||v>=palette.length||n>world.data.length-end)invalid();
    world.data.fill(v,end,end+n);
    end+=n;
  }
  if(end!==world.data.length)invalid();
  world.all();
  return world;
}

// Intersect the finite volume first. Traverse voxels in ray order, including
// empty boundary cells, without relying on the last frame's display meshes.
export function hits(world,start,dir){
  const s=world.size;
  if(!start.every(Number.isFinite)||!dir.every(Number.isFinite)||!dir.some(Boolean))return null;
  let near=0,far=Infinity,axis=-1;
  for(let k=0;k<3;k++){
    if(!dir[k]){
      if(start[k]<0||start[k]>=s[k])return null;
      continue;
    }
    const a=-start[k]/dir[k],b=(s[k]-start[k])/dir[k];
    const enter=Math.min(a,b);
    if(enter>=near){near=enter;axis=k;}
    far=Math.min(far,Math.max(a,b));
  }
  if(near>=far)return null;
  const cell=start.map((p,i)=>Math.floor(p+(near+1e-6)*dir[i]));
  const step=dir.map(Math.sign);
  const next=dir.map((v,i)=>v?(cell[i]+(v>0?1:0)-start[i])/v:Infinity);
  for(let n=0;n<s[0]+s[1]+s[2]&&world.inside(...cell);n++){
    const value=world.get(...cell);
    if(value){
      const normal=[0,0,0];
      if(axis>=0)normal[axis]=-step[axis];
      return {cell,normal,value};
    }
    near=Math.min(...next);
    if(near>=far)break;
    for(let i=0;i<3;i++)if(next[i]<=near+1e-9){
      cell[i]+=step[i];next[i]+=Math.abs(1/dir[i]);axis=i;
    }
  }
  return null;
}

export function edit(world,hit,mode,tint,radius,protect=false){
  const changed=[];
  const [cx,cy,cz]=hit.cell.map((v,i)=>v+(mode==='add'?hit.normal[i]:0));
  for(let z=-radius;z<=radius;z++)for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++){
    if(x*x+y*y+z*z>radius*radius)continue;
    const a=x+cx,b=y+cy,c=z+cz;
    if(!world.inside(a,b,c)||protect&&mode==='cut'&&b<12)continue;
    const value=world.get(a,b,c);
    if((mode==='add')===!!value)continue;
    if(world.set(a,b,c,mode==='cut'?0:tint))changed.push([world.index(a,b,c),value]);
  }
  return changed;
}
