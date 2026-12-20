// One small, editable set. The browser, the offline renderer and Blender read
// these same vertices. All geometry is in metres, including the moving prop.
import { poseAt } from './path.mjs';
const palettes={
  harbour:['#08112d','#ffad83','#185074','#111e44','#37588a','#56bcd8','#ffbb62','#f0542e','#fff5a9'],
  dune:['#40305a','#ffbf77','#984737','#4c2838','#b36142','#e99962','#ffdf92','#2f968c','#aaffec'],
  ice:['#1b3567','#f7c7d0','#5894b0','#24416f','#5086ad','#c1edea','#b7fffc','#f96336','#ffec9b']
};
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const shade=(a,k)=>a.map(v=>Math.min(255,Math.round(v*k)));
const tau=Math.PI*2;

function mesh(name) {
  const vertices=[],faces=[],colours=[];
  function poly(points,colour) {
    const first=vertices.length;
    vertices.push(...points);
    faces.push(points.map((_,i)=>first+i));
    colours.push(colour);
  }
  // Horizontal sections can taper or form a roof. Varying side values give
  // the silhouette clear depth with the same material in Blender's flat view.
  function tower(x,y,z,w,d,h,colour,n=4,taper=1,angle=n===4?Math.PI/4:0) {
    const ring=(level,r)=>Array.from({length:n},(_,i)=>{
      const a=angle+tau*i/n,k=(n===4?Math.SQRT1_2:.5)*r;
      return [x+w*k*Math.cos(a),y+d*k*Math.sin(a),z+level];
    });
    const bottom=ring(0,1),top=ring(h,taper);
    poly([...bottom].reverse(),shade(colour,.48));
    poly(top,shade(colour,1.18));
    for(let i=0;i<n;i++) {
      const j=(i+1)%n;
      const light=.8+.24*Math.cos(angle+tau*(i+.5)/n-.25);
      poly([bottom[i],bottom[j],top[j],top[i]],shade(colour,light));
    }
  }
  // Vertical ring centred on the path. The aperture stays open in the
  // scene itself, so an object can really pass through it.
  function ring(x,y,z,r,d,w,colour) {
    const sides=32;
    const p=(i,outer,back)=>[x+(r+(outer?w:0))*Math.cos(tau*i/sides),
      y+(back?d/2:-d/2),z+(r+(outer?w:0))*Math.sin(tau*i/sides)];
    for(let i=0;i<sides;i++){
      const j=i+1;
      for(const b of [false,true]){
        const face=[p(i,0,b),p(i,1,b),p(j,1,b),p(j,0,b)];
        poly(b?face.reverse():face,colour);
      }
      for(const out of [false,true]) {
        const face=[p(i,out,0),p(j,out,0),p(j,out,1),p(i,out,1)];
        poly(out?face:face.reverse(),shade(colour,.72));
      }
    }
  }
  return {poly,tower,ring,data:{name,vertices,faces,colours}};
}

export function stage(move) {
  const {place,actor,preset,frames}=move;
  let last=0;
  const heading=Array.from({length:frames},(_,i)=>{
    if(actor!=='glider') return 0;
    const a=poseAt(move,i-1).subject,b=poseAt(move,i+1).subject;
    if(Math.hypot(b[0]-a[0],b[1]-a[1])<.0001) return last;
    const angle=Math.atan2(a[0]-b[0],b[1]-a[1]);
    last=angle+tau*Math.round((last-angle)/tau);
    return last;
  });
  const [zenith,haze,water,ink,stone,edge,light,paint,glow]=palettes[place].map(rgb);
  const bay=mesh('Water and reflections'),sky=mesh('Distant ridges'),set=mesh('Stage'),prop=mesh('Subject');
  const {tower,ring}=set;
  bay.poly([[-96,-96,-.3],[96,-96,-.3],[96,96,-.3],[-96,96,-.3]],water);
  for(let i=0;i<200;i++){
    const x=Math.cos(i*43.14)*14,y=Math.sin(i*71.3)*14,d=.13+(i%15)*.095;
    bay.poly([[x-d,y,-.298],[x,y-.02,-.298],[x+d,y,-.298],[x,y+.02,-.298]],
      mix(water,Math.abs(x)<2.1?light:edge,.08+(i%6)*.038));
  }
  for(let i=0;i<34;i++){
    const a=i*tau/34,x=Math.cos(a),y=Math.sin(a);
    const h=3+3*Math.cos(i*5)**2+4*Math.sin(8*i)**4;
    sky.tower(x*24,y*24,-.4,10,9,h,mix(ink,stone,(i%4)*.16),6,.09);
    const height=1.4+(i%3)*1.25+Math.cos(a*4);
    set.tower(x*15,y*15,-.36,2.7,2.7,height,ink,6,.86);
    if(i%2===1){
      set.tower(x*15,y*15,height-.36,1.1,1.1,.16,light,6);
      set.tower(x*15,y*15,height-.2,1.45,1.45,1.7,stone,6,.07);
    }
  }
  // Parallel piers and distance marks give a speed reference at low angles.
  for(const side of [-1,1]) {
    tower(side*4.8,0,-.35,1,24,.52,ink);
    tower(side*4.8,0,.17,1.06,24,.09,stone);
    for(let i=-4;i<=4;i++){
      const x=side*4.8,y=i*2.8;
      tower(x,y,.26,.54,.54,1,stone);
      tower(x,y,1.26,.52,.52,.21,light);
      tower(x,y,1.47,.61,.61,.1,ink);
    }
    for(let i=-2;i<=2;i++){
      const x=side*8.3,y=i*4.2;
      tower(x,y,-.3,1.5,1.5,4,stone,8,.7);
      tower(x,y,3.7,1.4,1.4,.19,edge,8);
      tower(x,y,3.89,1.2,1.2,2.3,ink,8,.06);
    }
  }
  if(preset==='ring'||preset==='follow'||preset==='portal'){
    ring(0,0,1.94,1.66,.42,.34,stone);
    ring(0,-.23,1.94,1.69,.06,.055,light);
    for(const x of [-1,1]) tower(x*1.35,0,-.3,.42,.8,1.2,ink);
    if(preset==='portal'){
      for(const x of [-1,1]) {
        tower(x*4,0,-.3,4.2,.82,5.1,ink);
        tower(x*2.34,0,-.3,.29,.94,5.3,stone);
      }
      tower(0,0,3.9,4.4,.7,.9,ink);
    }
  }
  if(preset!=='follow'&&preset!=='relay'){
    const y=preset==='ring'?3:preset==='portal'?5:0;
    tower(0,y,-.31,3.2,3.2,.56,ink,12,.92);
    tower(0,y,.25,3,3,.085,light,12);
    tower(0,y,.335,3.05,3.05,.11,stone,12);
    tower(0,y,.445,1.21,1.21,.32,ink,12,.84);
  }
  if(preset==='orbit') {
    tower(-3.65,-3.65,-.31,.52,.52,4.3,ink,8);
    tower(-3.65,-3.65,3.99,.64,.64,.13,light,8);
  }
  if(preset==='relay') for(const [x,y] of [[-2,-1],[1.5,.6],[0,2],[-1.7,.6]]){
    tower(x,y,-.3,1.2,1.2,1.06,stone,8,.6);
    tower(x,y,.76,.74,.74,.08,light,8);
  }
  if(actor==='lantern'){
    const t=prop.tower;
    t(0,0,-.56,.5,.5,.14,ink,8,1.4);
    t(0,0,-.42,.64,.64,.69,paint,8,1.18);
    t(0,0,-.33,.66,.66,.48,glow,8,1.19);
    for(let i=0;i<8;i++) t(.34*Math.cos(i*tau/8),.34*Math.sin(i*tau/8),-.42,.044,.044,.7,ink);
    t(0,0,.26,.9,.9,.29,paint,8,.22);
    t(0,0,.55,.15,.15,.12,ink,8);
    prop.ring(0,0,.71,.075,.03,.026,light);
  } else if(actor==='glider') {
    const nose=[0,.82,.04],tail=[0,-.48,-.12];
    for(const s of [-1,1]) {
      const wing=[s*.96,-.41,.18],fin=[s*.17,-.32,.075];
      prop.poly([nose,wing,fin],s===1?paint:glow);
      prop.poly([nose,fin,tail],s===1?glow:paint);
      prop.poly([wing,tail,fin],ink);
      prop.poly([nose,tail,wing],shade(paint,.73));
    }
  } else if(actor==='mark') prop.tower(0,0,-.65,.54,.54,1.3,paint);
  return {sky:[zenith,haze],actor,heading,objects:[bay.data,sky.data,set.data,prop.data]};
}

function view(pose,width,height) {
  const [x,y,z]=pose.eye;
  const [dx,dy,dz]=pose.aim.map((v,k)=>v-pose.eye[k]);
  const r=Math.hypot(dx,dy),n=Math.hypot(r,dz);
  const rx=dy/r,ry=-dx/r,fx=dx/n,fy=dy/n,fz=dz/n;
  const ux=ry*fz,uy=-rx*fz,uz=r/n;
  const f=width*pose.lens/36;
  return {
    f,horizon:height*.5+f*fz/uz,
    local([i,j,k],offset) {
      const a=i-x+offset[0],b=j-y+offset[1],c=k-z+offset[2];
      return [a*rx+b*ry,a*ux+b*uy+c*uz,a*fx+b*fy+c*fz];
    },
    screen([i,j,k]) {return {x:width*.5+i*f/k,y:height*.5-j*f/k,z:k}}
  };
}
const zero=[0,0,0];
export function projectPoint(pose,point,width,height) {
  const camera=view(pose,width,height);
  return camera.screen(camera.local(point,zero));
}

const near=.055;
function clip(points) {
  const output=[];
  let a=points.at(-1);
  for(const b of points) {
    if((a[2]>=near)!==(b[2]>=near)) output.push(mix(a,b,(near-a[2])/(b[2]-a[2])));
    if(b[2]>=near) output.push(b);
    a=b;
  }
  return output;
}

const pack=([r,g,b])=>((r+.5)|0)|(((g+.5)|0)<<8)|(((b+.5)|0)<<16)|0xff000000;

// A small software depth buffer keeps the authored frames available on
// devices without WebGL and in the local video encoder. Pixel centres own
// the samples. Reciprocal depth is linear after perspective division.
export function frameView(world,pose,width,height) {
  const pixels=new Uint8ClampedArray(width*height*4);
  const rgb=new Uint32Array(pixels.buffer),depth=new Float32Array(width*height);
  const subject=new Uint8Array(width*height);
  const cam=view(pose,width,height),[night,haze]=world.sky;
  for(let j=0;j<height;j++){
    const t=Math.min(1,Math.max(0,(cam.horizon-j)/(cam.f*.43)));
    rgb.fill(pack(mix(haze,night,t**.58)),j*width,(j+1)*width);
  }
  function draw(a,b,c,colour,isProp) {
    const u=b.x-a.x,v=b.y-a.y,w=c.x-a.x,h=c.y-a.y;
    const det=u*h-v*w;
    if(Math.abs(det)<.001) return;
    const x0=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)-.5));
    const x1=Math.min(width-1,Math.floor(Math.max(a.x,b.x,c.x)-.5));
    const y0=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)-.5));
    const y1=Math.min(height-1,Math.floor(Math.max(a.y,b.y,c.y)-.5));
    if(x1<x0||y1<y0) return;
    const ax=h/det,ay=-w/det,bx=-v/det,by=u/det;
    const z=1/a.z,za=1/b.z-z,zb=1/c.z-z;
    for(let y=y0;y<=y1;y++){
      let p=(x0+.5-a.x)*ax+(y+.5-a.y)*ay,q=(x0+.5-a.x)*bx+(y+.5-a.y)*by;
      for(let i=y*width+x0,end=y*width+x1;i<=end;i++,p+=ax,q+=bx){
        if(p<-1e-7||q<-1e-7||p+q>1.0000001) continue;
        const d=z+za*p+zb*q;
        if(d<=depth[i]) continue;
        depth[i]=d;
        rgb[i]=colour;
        subject[i]=isProp;
      }
    }
  }
  for(const mesh of world.objects) {
    const prop=mesh.name==='Subject';
    const offset=prop?pose.subject:zero;
    const yaw=prop?world.heading[pose.frame]:0;
    const co=Math.cos(yaw),si=Math.sin(yaw);
    const local=mesh.vertices.map(([x,y,z])=>cam.local(yaw?[co*x-si*y,si*x+co*y,z]:[x,y,z],offset));
    const projected=local.map(v=>v[2]<near?null:cam.screen(v));
    for(let i=0;i<mesh.faces.length;i++){
      const face=mesh.faces[i];
      let pts=face.map(k=>projected[k]);
      if(pts.includes(null)) pts=clip(face.map(k=>local[k])).map(cam.screen);
      if(pts.length<3) continue;
      const colour=pack(mesh.colours[i]);
      for(let j=2;j<pts.length;j++) draw(pts[0],pts[j-1],pts[j],colour,prop?1:0);
    }
  }
  let visible=0;
  const [r,g,b]=mix(night,haze,.57);
  for(let i=0;i<depth.length;i++){
    visible+=subject[i];
    if(depth[i]===0||depth[i]>.135) continue;
    const fog=Math.min(.82,(.135-depth[i])*.32/depth[i]);
    pixels[i*4]+=(r-pixels[i*4])*fog;
    pixels[i*4+1]+=(g-pixels[i*4+1])*fog;
    pixels[i*4+2]+=(b-pixels[i*4+2])*fog;
  }
  if(visible&&world.actor==='lantern'){
    const p=cam.screen(cam.local(pose.subject,zero));
    const radius=cam.f*1.4/p.z;
    // Only visible surfaces at the lamp or beyond receive a warm halo.
    for(let y=Math.max(0,Math.floor(p.y-radius));y<Math.min(height,p.y+radius);y++){
      for(let x=Math.max(0,Math.floor(p.x-radius));x<Math.min(width,p.x+radius);x++){
        const i=y*width+x;
        if(!subject[i]&&depth[i]>1/p.z) continue;
        const f=Math.max(0,1-((x-p.x)**2+(y-p.y)**2)/(radius*radius));
        const energy=f*f*f*(subject[i]?48:36);
        pixels[i*4]+=energy;
        pixels[i*4+1]+=energy*.62;
        pixels[i*4+2]+=energy*.17;
      }
    }
  }
  return {pixels,visible};
}
