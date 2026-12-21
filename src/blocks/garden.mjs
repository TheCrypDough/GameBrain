import {ink as p,noise} from './palette.mjs';

// All scenery outside the creator's cutaway is an original practice border.
// Keep vegetation and the shoreline away from interior floor cells.
export function garden(w,ground){
  const {nx,nz}=w;
  const rim=new Uint8Array(nx*nz);
  function tree(x,y,z,i){
    const h=6+i%6;
    for(let n=0;n<h;n++)w.set(x,y+n,z,p.bark);
    for(let j=0;j<=h;j++){
      const r=(h-j)*.33+.35+(j%3===0?.6:0);
      for(let u=-4;u<=4;u++)for(let k=-4;k<=4;k++){
        if(Math.hypot(u,k)>r)continue;
        const c=j>h*.65?p.leaflet:j%3?p.leaf:p.pine;
        w.set(x+u,y+h-4+j,z+k,c);
      }
    }
  }
  let seed=0;
  for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){
    const index=z*nx+x;
    const d=Math.min(x,nx-x-1,z,nz-z-1);
    const shore=d+(Math.sin(x*.53)+Math.cos(z*.37)+Math.cos((x+z)*.26))*1.15;
    const corner=Math.hypot(Math.max(0,14-Math.min(x,nx-1-x)),Math.max(0,14-Math.min(z,nz-1-z)));
    const edge=Math.min(shore-4,11-corner);
    if(edge<0&&!ground[index])continue;
    const stony=edge<2;
    const n=noise(x,0,z);
    const top=ground[index]?11:stony?8+Math.floor(1.95*n):edge<4?10:11;
    const bottom=Math.max(0,Math.floor(6-edge*.3+1.8*Math.sin(z*.41)+n));
    for(let y=bottom;y<top;y++){
      const rock=y<top-3||stony;
      w.set(x,y,z,rock?(noise(Math.floor(x/3),Math.floor(y/2),Math.floor(z/4))>.63?p.steel:p.slate):
        y===top-1?p.clay:p.bark);
    }
    if(!w.get(x,top,z)){
      const path=z>=nz-16&&Math.abs(x-nx*.5)<4;
      w.set(x,top,z,stony?n>.5?p.stone:p.slate:path?n>.45?p.sand:p.cedar:n>.78?p.moss:p.grass);
    }
    if(d<14&&top===11&&!ground[index]&&!(z>=nz-16&&Math.abs(x-nx*.5)<5)){
      rim[index]=1;
      if(n>.9)w.set(x,12,z,n>.965?n>.98?p.marigold:p.petal:p.leaflet);
    }
    if(Math.min(x,nx-1-x,z,nz-1-z)>12||n>.35)continue;
    if(z>nz-13&&Math.abs(x-nx*.5)<6)continue;
    if((x%9===2||z%9===2)&&n<.12&&rim[index]&&(z<nz-16||x<nx*.27||x>nx*.73)){
      if(noise(x,99,z)>.48)tree(x,12,z,seed++);
    }
  }
}
