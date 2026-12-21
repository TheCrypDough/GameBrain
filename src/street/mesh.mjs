import { random } from './plan.mjs';

// Each finish occupies one horizontal band. The two-pixel gutters keep
// bilinear filtering inside the band. U repeats along the same material.
export const finishes = ['plaster','timber','tile','cobbles','silk','metal','leaf','lamp'];
export const atlasSize = 512, density = 16;

export function trimSheet() {
  const w=atlasSize, rows=w/finishes.length, rng=random(921);
  const pixels=new Uint8Array(w*w*4);
  for (let y=0;y<w;y++) for (let x=0;x<w;x++) {
    const strip=Math.floor(y/rows);
    const h=Math.max(2,Math.min(rows-3,y%rows))-2;
    const noise=rng()*2-1;
    const row=Math.floor(h/6);
    const a=(x+(row%2)*7)%14, b=h%6;
    const grain=Math.sin(.91*h+Math.sin(x*.08)+Math.cos(x*.2)*.42);
    let shade=241+noise*10;
    if (strip===0) shade=244+noise*9+(Math.sin(.12*x)+Math.cos(h*.8+x*.24))*3;
    if (strip===1) shade=225+noise*13+grain*12-(h%9===0?40:0);
    if (strip===2) shade=235+noise*8-(b===0?68:b===1?26:0)-(a===0?26:0);
    if (strip===3) shade=224+noise*12-(a===0||b===0?55:a===1||b===1?-9:0)+Math.sin(Math.floor(x/14)*17+row*3)*9;
    if (strip===4) shade=241+noise*5+(x%3)*2+(h%3)*2;
    if (strip===5) shade=238+noise*4+(h%8===0?12:0);
    if (strip===6) shade=233+noise*16;
    if (strip===7) shade=255;
    const offset=4*(x+y*w);
    pixels.fill(Math.min(255,Math.round(shade)),offset,offset+3);
    pixels[offset+3]=255;
  }
  return pixels;
}

const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const len=v=>Math.hypot(...v);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const mul=(v,k)=>v.map(value=>value*k);
const unit=v=>mul(v,1/(len(v)||1));
const between=(a,b,k)=>a.map((v,j)=>v+(b[j]-v)*k);
const decode=c=>c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4;
const rgb=color=>[16,8,0].map(n=>decode(((color>>n)&255)/255));
const point=p=>[p[0],p[1],32-p[2]];
const span=(atlasSize/8-6)/density;

export function mesh(name,kind='detail',region='common') {
  const bin=()=>({ pos:[], normal:[], color:[], uv:[], indices:[] });
  const main=bin(), glow=bin();
  let pieces=0;

  function face(a,b,c,d,paint,finish='plaster',shade=1) {
    const band=finishes.indexOf(finish);
    if (band<0) throw Error('Unknown trim');
    const buffer=finish==='lamp' ? glow : main;
    const { pos,normal,color,uv,indices }=buffer;
    const [A,B,C,D]=[a,b,c,d].map(point);
    const width=Math.max(len(sub(B,A)),len(sub(C,D)));
    const height=Math.max(len(sub(D,A)),len(sub(C,B)));
    if (Math.min(width,height)<1e-6) return;
    const n=unit(cross(sub(B,A),sub(D,A)));
    const tint=mul(rgb(paint),shade);
    const count=Math.max(1,Math.ceil(height/span));
    const u0=(pieces*67%atlasSize)/atlasSize, u1=u0+width*density/atlasSize;
    const v0=band/8+3/atlasSize, v1=v0+height*density/count/atlasSize;
    for(let j=0;j<count;j++) {
      const i=pos.length/3;
      const cap=j===count-1 && len(sub(C,D))<1e-7;
      pos.push(...between(A,D,j/count),...between(B,C,j/count),...between(B,C,(j+1)/count));
      if(!cap) pos.push(...between(A,D,(j+1)/count));
      for(let k=0;k<(cap?3:4);k++){ normal.push(...n); color.push(...tint); }
      uv.push(u0,v1,u1,v1,cap?(u0+u1)/2:u1,v0);
      indices.push(i,i+1,i+2);
      if(!cap) { uv.push(u0,v0); indices.push(i,i+2,i+3); }
    }
    pieces++;
  }

  function box(x,y,d,w,h,l,paint,finish='plaster') {
    const a=x-w/2,b=x+w/2,p=d-l/2,q=d+l/2,u=y-h/2,v=y+h/2;
    face([a,u,p],[b,u,p],[b,v,p],[a,v,p],paint,finish,.96);
    face([b,u,q],[a,u,q],[a,v,q],[b,v,q],paint,finish,.88);
    face([b,u,p],[b,u,q],[b,v,q],[b,v,p],paint,finish,.9);
    face([a,u,q],[a,u,p],[a,v,p],[a,v,q],paint,finish,.94);
    face([a,v,p],[b,v,p],[b,v,q],[a,v,q],paint,finish);
    face([a,u,q],[b,u,q],[b,u,p],[a,u,p],paint,finish,.64);
  }

  function drum(x,y,d,r0,r1,h,paint,finish='metal',sides=10,turn=0) {
    // A small top radius avoids degenerate side faces on a pointed cap.
    const rim=(r,h,i)=>[x+Math.cos(turn+i*2*Math.PI/sides)*r,h,d+Math.sin(turn+i*2*Math.PI/sides)*r];
    for(let i=0;i<sides;i++) {
      const a=rim(r0,y,i),b=rim(r0,y,i+1),c=rim(r1,y+h,i+1),u=rim(r1,y+h,i);
      face(a,b,c,u,paint,finish,.92+.06*Math.cos(i));
      face(u,c,[x,y+h,d],[x,y+h,d],paint,finish);
      face(b,a,[x,y,d],[x,y,d],paint,finish,.72);
    }
  }

  function beam(a,b,r,paint,finish='metal') {
    const axis=unit(sub(b,a)), tangent=unit(cross(axis,Math.abs(axis[1])>.97?[1,0,0]:[0,1,0]));
    const other=cross(axis,tangent);
    const edge=(v,i)=>v.map((x,j)=>x+r*(tangent[j]*[1,1,-1,-1][i]+other[j]*[1,-1,-1,1][i]));
    for (let i=0;i<4;i++) {
      const k=(i+1)%4;
      face(edge(a,i),edge(a,k),edge(b,k),edge(b,i),paint,finish);
    }
  }

  function bundle() {
    const result=[];
    for (const [data,lit] of [[main,false],[glow,true]]) if (data.indices.length) {
      result.push({name:name+(lit?' · Light':''),kind,region,lit, pos:new Float32Array(data.pos),
        normal:new Float32Array(data.normal), color:new Float32Array(data.color), uv:new Float32Array(data.uv),
        indices:data.pos.length/3>65535 ? new Uint32Array(data.indices) : new Uint16Array(data.indices)});
    }
    return result;
  }
  return { box,face,drum,beam,bundle };
}
