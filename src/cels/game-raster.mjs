// A small supersampled game raster. Keep editable marks, erased strokes and
// notes on the Studio host. Only composited RGBA pixels leave in a game.
import {formats,readClip} from './model.mjs';

export const edge=96;
const side=edge*4;

function sheet(w,h){
  const pixels=new Uint32Array(w*h);
  let color;
  const first=n=>Math.ceil(n-.5);
  function rows(a,b,visit){
    const end=Math.min(h,first(b));
    for(let j=Math.max(0,first(a));j<end;j++)visit(j,j+.5);
  }
  function span(j,a,b){
    if(a<w&&b>0)pixels.fill(color,j*w+Math.max(0,first(a)),j*w+Math.min(w,first(b)));
  }
  function oval(x,y,rx,ry){
    if(!rx||!ry)return;
    rows(y-ry,y+ry,(j,v)=>{
      const half=rx*Math.sqrt(Math.max(0,1-((v-y)/ry)**2));
      span(j,x-half,x+half);
    });
  }
  // Round joins and caps. Sweep the strip between two disks one row
  // at a time, so even an off-screen diagonal has bounded cost.
  function stroke(x,y,a,b,r){
    oval(a,b,r,r);
    const dx=a-x,dy=b-y,len=Math.hypot(dx,dy);
    if(!len)return;
    const pad=r*len;
    rows(Math.min(y,b)-r,Math.max(y,b)+r,(j,v)=>{
      let left=Math.min(x,a)-r,right=Math.max(x,a)+r;
      const t=v-y;
      if(dy){
        const u=x+dx*t/dy,d=pad/Math.abs(dy);
        left=Math.max(left,u-d);right=Math.min(right,u+d);
      }
      if(dx){
        const u=x-dy*t/dx,end=u+len*len/dx;
        left=Math.max(left,Math.min(u,end));right=Math.min(right,Math.max(u,end));
      }else if(v<Math.min(y,b)||v>Math.max(y,b))return;
      if(right>left)span(j,left,right);
    });
  }
  function mark({tool,xy,width,color:hex}){
    const px=i=>xy[i]*w/10000,py=i=>xy[i+1]*h/10000;
    const x=px(0),y=py(0),last=xy.length-2;
    const a=px(last),b=py(last),r=Math.max(.65,width*Math.min(w,h)/1440);
    color=tool==='eraser'?0:parseInt(hex.slice(1),16);
    // Alpha also distinguishes black ink from transparent pixels.
    if(tool!=='eraser')color|=0xff000000;
    if(tool==='fillBox'){
      rows(Math.min(y,b),Math.max(y,b),j=>span(j,Math.min(x,a),Math.max(x,a)));
      return;
    }
    const cx=(x+a)/2,cy=(y+b)/2,rx=Math.abs(x-a)/2,ry=Math.abs(y-b)/2;
    if(tool==='fillOval'){oval(cx,cy,rx,ry);return;}
    if(tool==='box'){
      stroke(x,y,a,y,r);stroke(a,y,a,b,r);stroke(a,b,x,b,r);stroke(x,b,x,y,r);
      return;
    }
    let u=x,v=y;
    function line(tx,ty){stroke(u,v,tx,ty,r);u=tx;v=ty;}
    if(tool==='oval'){
      u=cx+rx;v=cy;
      const n=Math.min(256,Math.max(16,Math.ceil(6*Math.sqrt(Math.max(rx,ry)))));
      for(let i=1;i<=n;i++)line(cx+rx*Math.cos(2*Math.PI*i/n),cy+ry*Math.sin(2*Math.PI*i/n));
      return;
    }
    oval(x,y,r,r);
    for(let i=2;i<last;i+=2){
      const x0=u,y0=v,mx=px(i),my=py(i),tx=(mx+px(i+2))/2,ty=(my+py(i+2))/2;
      const n=Math.min(24,Math.max(1,Math.ceil(Math.sqrt(Math.hypot(x0-2*mx+tx,y0-2*my+ty)))));
      for(let j=1;j<=n;j++){
        const t=j/n,q=1-t;
        line(q*q*x0+2*q*t*mx+t*t*tx,q*q*y0+2*q*t*my+t*t*ty);
      }
    }
    line(a,b);
  }
  return marks=>{pixels.fill(0);for(const item of marks)mark(item);return pixels;};
}

export function rasterAction(value){
  const {fps,size,poses}=readClip(value);
  const [width,height]=formats[size],scale=side/Math.max(width,height);
  const w=Math.round(width*scale),h=Math.round(height*scale),layer=sheet(w,h);
  const drawings=poses.map(({paint,ink})=>{
    const visible=layer(paint).slice(),lines=layer(ink);
    for(let i=0;i<visible.length;i++)if(lines[i])visible[i]=lines[i];
    return visible;
  });
  return fitPlayer(drawings,w,h,poses,fps,'Draw the player in Ink or Color on every pose.');
}

export function fitPlayer(drawings,w,h,poses,fps,help){
  let left=w,top=h,right=-1,bottom=-1;
  for(const [index,pixels] of drawings.entries()){
    let any=false;
    for(let i=0;i<pixels.length;i++){
      if(!pixels[i])continue;
      const x=i%w,y=Math.floor(i/w);
      left=Math.min(x,left);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      any=true;
    }
    if(!any)throw new Error('Pose '+(index+1)+' is empty. '+help);
  }
  // A common crop across the whole action preserves squash, steps and arcs.
  const ratio=Math.max(right-left+1,bottom-top+1)/(edge-2);
  const x0=(right+left+1-edge*ratio)/2,y0=bottom+1-(edge-1)*ratio;
  const rgba=Buffer.alloc(edge*edge*poses.length*4);
  let at=0;
  for(const drawing of drawings){
    for(let y=0;y<edge;y++)for(let x=0;x<edge;x++){
      let red=0,green=0,blue=0,count=0;
      for(let j=0;j<4;j++)for(let i=0;i<4;i++){
        const a=Math.floor(x0+(x+(i+.5)/4)*ratio),b=Math.floor(y0+(y+(j+.5)/4)*ratio);
        if(a<0||a>=w||b<0||b>=h)continue;
        const c=drawing[b*w+a];
        if(!c)continue;
        const alpha=c>>>24;
        red+=(c>>16&255)*alpha;green+=(c>>8&255)*alpha;blue+=(c&255)*alpha;count+=alpha;
      }
      if(count){
        rgba[at]=Math.round(red/count);rgba[at+1]=Math.round(green/count);
        rgba[at+2]=Math.round(blue/count);rgba[at+3]=Math.round(count/16);
      }
      at+=4;
    }
  }
  return {edge,fps,holds:poses.map(p=>p.hold),rgba};
}
