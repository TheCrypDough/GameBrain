// An original silent teaching plate. The same fixed-step cloth solver used
// on deck drives the garment here. Keep the baked film free of artwork.
import {Vector3} from 'three';
import {environmentCloth} from '../environment-cloth.mjs';
import {clothSimulation} from '../environment/three/live-cloth.mjs';

export const capePlate={width:768,height:432,frames:60};
const {width:w,height:h}=capePlate;
const {sin,cos,min,max,floor,ceil}=Math;
const unit=x=>max(0,min(1,x));
const mix=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*unit(t));
const blue=[26,34,58],night=[17,23,38],rust=[181,87,54],gold=[252,169,78];

function noise(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}

function drawing(pixels,W,H){
  function dot(x,y,color,a=1){
    x=Math.round(x);y=Math.round(y);
    if(x<0||x>=W||y<0||y>=H)return;
    const i=4*(x+y*W);
    for(let k=0;k<3;k++)pixels[i+k]+=(color[k]-pixels[i+k])*a;
    pixels[i+3]=255;
  }
  function line(x,y,u,v,color,a=1){
    const n=ceil(max(Math.abs(x-u),Math.abs(y-v)))||1;
    for(let i=0;i<=n;i++)dot(x+(u-x)*i/n,y+(v-y)*i/n,color,a);
  }
  function shape(p,color,a=1){
    const ys=p.filter((_,i)=>i%2);
    for(let y=ceil(min(...ys));y<max(...ys);y++){
      const xs=[];
      for(let i=0;i<p.length;i+=2){
        const j=(i+2)%p.length;
        if((p[i+1]>y)!==(p[j+1]>y))
          xs.push(p[i]+(p[j]-p[i])*(y-p[i+1])/(p[j+1]-p[i+1]));
      }
      xs.sort((x,y)=>x-y);
      for(let i=0;i<xs.length;i+=2)line(ceil(xs[i]),y,floor(xs[i+1]),y,color,a);
    }
  }
  return {dot,line,shape};
}

function mountainPass(){
  const picture=new Uint8ClampedArray(w*h*4);
  const {dot,line,shape}=drawing(picture,w,h),roll=noise(12);
  for(let y=0;y<h;y++){
    const sky=mix([80,73,118],[255,155,107],y/162);
    for(let x=0;x<w;x++){
      const r=Math.hypot(x-601,y-134);
      const c=mix(sky,[255,201,126],1-r/325);
      dot(x,y,r<68?[255,238,168]:c);
    }
  }
  for(let i=0;i<74;i++){
    const x=roll()*w,y=roll()*164,l=roll()*128;
    shape([x-l,y,x,y-roll()*8,x+l*.5,y-2,x+l,y+1,x-45,y+2],[255,211,158],.12+roll()*.38);
  }
  for(let j=0;j<5;j++){
    const color=mix([199,97,90],[32,42,68],j/4),light=mix([255,192,130],[85,73,92],j/4);
    for(let x=0;x<w;x++){
      const z=sin(x*.032+j*4)*18+sin(x*.014+j*1.3)*34+sin(x*.105-j*3)*5+roll()*3;
      const y=129+j*35+z-.12*Math.abs(x-440);
      line(x,y,x,h,color);
      const snow=max(0,118+j*27-y)*(.15+.16*cos(x*.18));
      if(snow>0)line(x,y,x,y+snow+roll()*4,light,.75);
      if(j>=3&&roll()>.7){
        const len=roll()*22;
        shape([x-3,y+4,x,y-len,x+3,y+4],color);
      }
    }
  }
  // A distant watchtower with warm windows on the far ridge.
  for(const [x,y,s] of [[84,98,19],[130,144,13],[674,167,14]]){
    shape([x-s*1.2,y+145,x-s,y,x+s,y,x+s*1.2,y+145],[70,53,78]);
    shape([x-s*1.4,y,x,y-2*s,x+s*1.4,y],blue);
    line(x,y-2*s,x,y-3*s,night);
    shape([x,y-3*s,x+1.9*s,y-2.8*s,x,y-2.6*s],rust);
    shape([x-2.5*s,y+117,x-1.24*s,y+92,x+.8*s,y+91,x+3*s,y+136,x+3*s,h,x-2.5*s,h],[41,44,68]);
    for(let k=-1;k<=1;k++)for(let a=0;a<=1;a++)line(x+k*s*.5+a,y+6,x+k*s*.5+a,y+14,gold);
  }
  for(let i=0;i<180;i++){
    const x=roll()*w,y=238+roll()*73;
    line(x,y,x+roll()*3,y,gold,.25+roll()*.65);
  }
  for(let i=0;i<70;i++){
    const x=roll()*w,y=245+roll()*180,len=28+roll()*76;
    line(x,y-len,x,h,night);
    for(let k=0;k<7;k++){
      const a=y-len+len*k/8,d=3+k*2;
      shape([x,a-7,x-d,a+len*.33,x,a+len*.25,x+d,a+len*.33],night);
    }
  }
  // A traveller seen from behind. Paired pauldrons frame the pinned edge.
  shape([195,432,232,123,312,87,456,87,538,123,574,432],night);
  for(const side of [-1,1]){
    const panel=(p,c)=>shape(p.map((n,i)=>i%2?n:384+side*n),c);
    panel([110,111,146,112,167,159,184,331,163,370,95,300],blue);
    for(let k=0;k<4;k++){
      const y=127+k*40;
      panel([120,y,167,y-4,180+k*4,y+32,147,y+24,108,y+12],night);
      panel([133,y,167,y-4,178+k*4,y+26,161,y+12],side>0?rust:[66,59,87]);
    }
    panel([54,78,136,86,165,112,177,154,116,134,94,114],side>0?gold:rust);
    panel([55,84,134,92,160,115,170,146,115,132],side>0?rust:blue);
  }
  // Belt and folds of the longer tunic below the woven mantle.
  shape([229,283,516,302,551,432,217,432],[29,38,62]);
  shape([252,294,322,358,305,432,209,432],night);
  shape([444,341,502,335,528,432,507,432],night);
  shape([229,391,547,365,545,404,223,424],[90,51,56]);
  line(230,393,547,367,rust);
  line(224,419,543,402,rust);
  for(let k=0;k<16;k++){
    const x=239+k*19,y=404-k*1.36;
    shape([x-2,y,x,y-3,x+2,y,x,y+3],gold);
  }
  shape([429,373,481,369,484,407,432,410],gold);
  shape([433,378,477,374,480,403,436,405],night);
  shape([439,384,471,380,474,397,442,399],rust);
  line(448,390,480,387,gold);
  shape([309,100,330,60,333,30,350,11,397,5,427,26,439,71,468,101,390,133],night);
  shape([326,84,346,27,361,13,396,9,425,28,413,70,389,84],blue);
  shape([388,7,401,6,429,27,442,69,458,89,424,77,410,29],rust);
  shape([406,13,427,25,440,55,425,40],gold);
  shape([342,64,389,35,372,73,436,47,416,87,384,97],night,.6);
  return picture;
}

const side=384;
function tapestry(){
  const pixels=new Uint8ClampedArray(side*side*4);
  const {line,shape,dot}=drawing(pixels,side,side);
  const roll=noise(8);
  const stitch=[126,195,191],trim=[255,207,117];
  for(let y=0;y<side;y++){
    const middle=mix([27,77,103],[16,48,76],y/side);
    for(let x=0;x<side;x++){
      const thread=x+sin(y*.02+x*.11)*1.4;
      const light=sin(thread*.13+y*.005)*.056+cos(thread*.041)*.065+roll()*.115;
      dot(x,y,mix(middle,light>0?stitch:night,Math.abs(light)*.8));
    }
  }
  for(let i=0;i<1100;i++){
    const x=roll()*side,y=roll()*side;
    line(x,y,x+roll()*3,y+2,roll()<.5?night:stitch,.14+roll()*.4);
  }
  // Loose clusters of stitched stars give the tracker distinct landmarks.
  for(let i=0;i<46;i++){
    let x=22+roll()*340,y=16+roll()*332;
    const color=roll()<.35?trim:stitch;
    for(let k=0;k<5;k++){
      const u=x+(roll()-.5)*46,v=y+(roll()-.5)*46;
      line(x,y,u,v,color,.36);
      const r=k===0?4+roll()*3:1+roll()*2;
      shape([x-r,y,x,y-r,x+r,y,x,y+r],color,.68+roll()*.28);
      if(!k)line(x,y-r*1.7,x,y+r*1.7,trim,.92);
      x=u;y=v;
    }
  }
  for(let i=0;i<side;i++){
    const a=i%24;
    for(const [t,c] of [[1,night],[4,gold],[11,stitch],[15,trim],[21,stitch]]){
      const dx=t===11?7+Math.abs(a-12)*.6:t;
      dot(dx,i,c);dot(side-1-dx,i,c);
      dot(i,side-1-dx,c);
    }
    const arc=7+19*(1-((i-192)/192)**2);
    for(const t of [0,1,6])dot(i,arc+t,t===6?stitch:gold);
    if(i%43===20)shape([i-6,arc,i,arc-6,i+6,arc,i,arc+13],trim);
  }
  return pixels;
}

// Perspective-correct interpolation of the stitched design on the same
// vertices as the live scene. A depth buffer keeps the front fold visible.
function wear(picture,texture,model,points){
  const depth=new Float32Array(w*h);
  const normals=points.map(()=>new Vector3());
  const {triangles,uv}=model;
  const e=new Vector3(),n=new Vector3();
  for(let i=0;i<triangles.length;i+=3){
    const a=triangles[i],b=triangles[i+1],c=triangles[i+2];
    n.subVectors(points[b],points[a]).cross(e.subVectors(points[c],points[a]));
    normals[a].add(n);normals[b].add(n);normals[c].add(n);
  }
  const sun=new Vector3(1,.26,.32).normalize();
  const projected=points.map((p,i)=>{
    const z=1/(1-.32*(p.z-.24));
    const light=normals[i].normalize().dot(sun);
    const [u,v]=uv[i];
    return {x:w/2+p.x*320*z,y:82+(1.25-p.y)*320*z,z,u:u*z,v:v*z,light:light*z};
  });
  for(let i=0;i<triangles.length;i+=3){
    const a=projected[triangles[i]],b=projected[triangles[i+1]],c=projected[triangles[i+2]];
    const X=b.x-a.x,Y=b.y-a.y,U=c.x-a.x,V=c.y-a.y;
    const det=X*V-U*Y;
    if(Math.abs(det)<.001)continue;
    const x0=max(0,ceil(min(a.x,b.x,c.x))),x1=min(w-1,floor(max(a.x,b.x,c.x)));
    const y0=max(0,ceil(min(a.y,b.y,c.y))),y1=min(h-1,floor(max(a.y,b.y,c.y)));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const l=((x-a.x)*V-(y-a.y)*U)/det,m=((y-a.y)*X-(x-a.x)*Y)/det,k=1-l-m;
      if(min(k,l,m)<-1e-7)continue;
      const z=k*a.z+l*b.z+m*c.z,p=y*w+x;
      if(z<=depth[p])continue;
      depth[p]=z;
      const u=(k*a.u+l*b.u+m*c.u)/z,v=(k*a.v+l*b.v+m*c.v)/z;
      const tx=Math.round(u*(side-1)),ty=Math.round(v*(side-1));
      const at=(ty*side+tx)*4;
      const light=(k*a.light+l*b.light+m*c.light)/z;
      const value=max(.38,.8+.62*light);
      const glow=max(0,light-.36)**2*145;
      picture[4*p]=texture[at]*value+glow;
      picture[4*p+1]=texture[at+1]*value+.4*glow;
      picture[4*p+2]=texture[at+2]*value;
    }
  }
}

export function* capeFrames(){
  const setting=mountainPass(),texture=tapestry();
  const model=environmentCloth({material:'wool',width:1.03,length:.86});
  const sim=clothSimulation(model),gravity=new Vector3(0,-9.81,0);
  for(let frame=-30;frame<capePlate.frames;frame++){
    const t=frame/24;
    sim.advance(1/24,new Vector3(2.35+cos(t*4),.68,1.07+1.5*sin(t*4)),gravity,0);
    if(frame<0)continue;
    const image=setting.slice();
    wear(image,texture,model,sim.points);
    const {line,shape}=drawing(image,w,h),roll=noise(42);
    for(let i=0;i<9;i++){
      const x=489+roll()*127+t*31,y=31+roll()*90-t*4+sin(t*2+i),r=2+roll()*5;
      const rise=sin(t*8+i*2)*r*.6;
      line(x-r,y+rise,x,y+1,blue);line(x,y+1,x+r,y+rise-1,blue);
    }
    for(const x of [254,514]){
      shape([x-11,100,x,89,x+11,100,x,116],gold);
      shape([x-7,100,x,94,x+7,100,x,108],night);
      shape([x-4,100,x,97,x+4,100,x,104],[120,232,217]);
    }
    yield image;
  }
}
