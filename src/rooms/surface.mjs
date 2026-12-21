// The same tile data is available to headless mesh exports and WebGL.
// Distances represent one repeat in metres. Diffuse colours are in sRGB.
export const profiles={
  afternoon:{sun:[-8,6,-4],sky:0xfff3d6,air:0xc7dfee,bounce:0xd4a877,exposure:1.13,intensity:4.2},
  sunset:{sun:[-4,2.65,-11],sky:0xffb261,air:0xc6bad0,bounce:0xeb9261,exposure:1.08,intensity:5.8},
  blue:{sun:[7,9,-7],sky:0x90bcff,air:0x7586b4,bounce:0x775458,exposure:.84,intensity:1.95},
};

export const finishes={
  lime:[0xf1e4ce,'plaster',.88,0,1.8],
  chalk:[0xfff0db,'plaster',.65,0,1.8],
  stone:[0xc1b7a8,'stone',.76,0,2.4],
  brick:[0xb96b49,'brick',.82,0,1.2],
  oak:[0xd29b62,'oak',.55,0,2.4],
  cedar:[0x9d603c,'cedar',.62,0,1.6],
  steel:[0x244457,'plaster',.54,.15,1.6],
  jade:[0x3d857a,'weave',.83,0,.8],
  red:[0xc65f3d,'weave',.82,0,.8],
  brass:[0xf3b464,'plain',.28,.68,1],
  iron:[0x172831,'plain',.36,.52,1],
  glass:[0xb4e5ed,'plain',.08,.16,1],
  leaf:[0x56894b,'plain',.64,0,1],
  lamp:[0xffd377,'plain',.45,.1,1],
  books:[0xffffff,'plaster',.84,0,1],
  slate:[0x73777b,'stone',.82,0,2.4],
  blockout:[0xc5cbd1,'plain',.83,0,1],
};
export const color=name=>finishes[name][0];
export const tileSize=512;
const fract=v=>v-Math.floor(v);
function hash(x,y){
  let z=(Math.imul(4139,x+1)^Math.imul(97861,y+1))|0;
  z=Math.imul(z^(z>>>16),73244475);
  z=Math.imul(z^(z>>>16),73244475);
  return ((z^(z>>>16))>>>0)/4294967296;
}
const fade=v=>v*v*(3-2*v);
const mix=(a,b,f)=>a+(b-a)*f;
function noise(x,y,w,h){
  const a=Math.floor(x),b=Math.floor(y);
  const i=(a%w+w)%w,j=(b%h+h)%h,k=(i+1)%w,l=(j+1)%h;
  return mix(mix(hash(i,j),hash(k,j),fade(x-a)),mix(hash(i,l),hash(k,l),fade(x-a)),fade(y-b));
}
const sat=v=>Math.min(1,Math.max(0,v));
export function tile(kind,size=tileSize){
  const d=new Uint8ClampedArray(size*size*4),normal=new Uint8ClampedArray(d.length);
  const height=new Float32Array(size*size);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const u=(i+.5)/size,v=(j+.5)/size,k=j*size+i;
    const grain=hash(i,j)-.5,a=noise(u*9,v*9,9,9)-.5,b=noise(u*42,v*42,42,42)-.5;
    let h=a*.15+b*.09+grain*.12,tone=.943+grain*.07+a*.048+b*.037;
    if(kind==='oak'||kind==='cedar'){
      const [x,y,rows]=kind==='oak'?[u,v,12]:[v,u,10];
      const row=Math.floor(y*rows),board=hash(row,17);
      const edge=fract(y*rows),end=fract(x+board);
      const dev=noise(x*4,y*28,4,28)*.56+.21*a;
      const oak=noise(x*4,y*110+dev*5,4,110)-.5;
      const knots=Math.sin((y*102+.88*dev+oak*.21)*Math.PI*2);
      const pores=noise(x*40,y*230+dev*7,40,230)-.5;
      const lip=Math.min(edge,1-edge,end*rows,(1-end)*rows);
      const seam=sat(lip*33);
      tone=(.795+.12*board+.068*knots+.17*oak+.23*pores+grain*.08)*(.45+.55*seam);
      h=.16*pores+.18*oak+.1*board+.04*knots+.47*seam;
    }else if(kind==='stone'||kind==='brick'){
      const brick=kind==='brick',rows=brick?14:5,cols=brick?5:4;
      const x=u*cols+.5*(Math.floor(v*rows)%2)+b*.012;
      const y=v*rows+a*.018;
      const block=hash(Math.floor(x)%cols,Math.floor(y)%rows);
      const edge=Math.min(fract(x),1-fract(x),fract(y)*cols/rows,(1-fract(y))*cols/rows);
      const seam=sat((edge-(brick?.009:.003))*(brick?65:105));
      tone=(.78+block*.17+grain*.14+a*.085+b*.14)*(.55+.45*seam);
      h=.1*block+.135*a+.18*b+grain*.11+.7*seam;
    }else if(kind==='weave'){
      const weft=(i%4<2)!==(j%4<2);
      h=.11*grain+(weft?.09:0);
      tone=.9+grain*.14+(weft?.055:-.055);
    }
    d[k*4]=d[k*4+1]=d[k*4+2]=255*tone;d[k*4+3]=255;
    height[k]=h;
  }
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const k=(j*size+i)*4;
    const x=(height[j*size+(i+size-1)%size]-height[j*size+(i+1)%size])*1.5;
    const y=(height[((j+size-1)%size)*size+i]-height[((j+1)%size)*size+i])*1.5;
    const s=127.5/Math.hypot(x,y,1);
    normal[k]=128+x*s;normal[k+1]=128+y*s;normal[k+2]=128+s;normal[k+3]=255;
  }
  return {d:new Uint8Array(d.buffer),normal:new Uint8Array(normal.buffer),size};
}
