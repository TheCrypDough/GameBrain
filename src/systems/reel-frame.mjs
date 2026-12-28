// The preview and the film printer draw the same frame from a saved shot.
const tau=2*Math.PI;
const color=(hex,other,t)=>{
  const channel=i=>parseInt(hex.slice(i,i+2),16)*(1-t)+parseInt(other.slice(i,i+2),16)*t;
  return `rgb(${[1,3,5].map(i=>Math.round(channel(i))).join(',')})`;
};
const ease=t=>1-(1-Math.max(0,Math.min(1,t)))**3;

function crystal(ctx,colors,index,seconds,mode){
  const sides=5+index%5;
  const spin=seconds*.56+index*.54;
  const roll=.23+.18*Math.sin(seconds*.8);
  const points=[],faces=[];
  function vertex(x,y,z){
    const a=y*Math.cos(roll)+z*Math.sin(roll),b=z*Math.cos(roll)-y*Math.sin(roll);
    const u=x*Math.cos(.24)-a*Math.sin(.24),v=a*Math.cos(.24)+x*Math.sin(.24);
    points.push([u,v,b]);
  }
  vertex(0,-1.1,0);
  for(const [radius,y,angle] of [[.64,-.68,0],[.91,-.12,.5],[.75,.3,.25]]){
    for(let n=0;n<sides;n++){
      const theta=(n+angle)*tau/sides+spin;
      vertex(radius*Math.cos(theta),y,radius*Math.sin(theta));
    }
  }
  vertex(0,1.13,0);
  function triangle(a,b,c){
    const vertices=[points[a],points[b],points[c]];
    const [[x,y,z],[u,v,w],[j,k,l]]=vertices;
    const nx=(v-y)*(l-z)-(w-z)*(k-y);
    const ny=(w-z)*(j-x)-(u-x)*(l-z);
    const nz=(u-x)*(k-y)-(v-y)*(j-x);
    const glow=Math.min(1,Math.max(0,.28+(-nx*.54-ny*.76+nz*.32)*Math.sign(nz)/Math.hypot(nx,ny,nz)));
    const value=mode==='glass'?glow:Math.round(glow*4)/4;
    const step=Math.min(3,Math.floor(value*4));
    const fill=color(colors[step],colors[step+1],value*4-step);
    const path=new Path2D();
    for(const [px,py,pz] of vertices){
      const scale=4.8/(4.8-pz);
      path.lineTo(px*scale,py*scale);
    }
    path.closePath();
    faces.push({path,fill,z:(z+w+l)/3});
  }
  for(let i=0;i<sides;i++){
    let a=i+1,b=1+(i+1)%sides;
    triangle(0,a,b);
    for(let row=0;row<2;row++){
      triangle(a,a+sides,b);
      triangle(b,a+sides,b+sides);
      a+=sides;b+=sides;
    }
    triangle(a,points.length-1,b);
  }
  faces.sort((a,b)=>a.z-b.z);
  ctx.save();
  ctx.lineJoin='round';
  for(const {path,fill} of faces){
    ctx.fillStyle=fill;ctx.fill(path);
    ctx.strokeStyle=mode==='ink'?'#111324':mode==='paper'?fill:'#ffffff40';
    ctx.lineWidth=mode==='ink'?.012:.005;ctx.stroke(path);
  }
  ctx.restore();
}

function textLayout(ctx,content,width,max,lines,weight){
  const words=typeof Intl.Segmenter==='function'?
    Array.from(new Intl.Segmenter(undefined,{granularity:'word'}).segment(content),v=>v.segment):Array.from(content);
  let rows,size=max;
  for(;size>=10;size-=2){
    ctx.font=weight+' '+size+'px system-ui, sans-serif';
    rows=[''];
    for(const word of words){
      const prior=rows.at(-1);
      if(ctx.measureText(prior+word).width>width&&prior.trim()){
        rows.push(word.trimStart());
      }else rows[rows.length-1]+=word;
    }
    if(rows.length<=lines&&rows.every(str=>ctx.measureText(str).width<=width))break;
  }
  return {rows,size,font:ctx.font};
}

function writer(ctx){
  const cache=new Map();
  return function copy(content,x,y,width,max,lines,weight,tone,align){
    const key=max+' '+content;
    if(!cache.has(key))cache.set(key,textLayout(ctx,content,width,max,lines,weight));
    const {font,rows,size}=cache.get(key);
    ctx.font=font;
    ctx.fillStyle=tone;ctx.textAlign=align;ctx.textBaseline='middle';
    rows.forEach((row,i)=>ctx.fillText(row.trim(),x,y+size*1.12*(i-(rows.length-1)*.5),width));
  };
}

export function setup(plan,canvas=document.createElement('canvas')){
  const {width:w,height:h,palette:colors,mode,shots,frames,fps}=plan;
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{alpha:false});
  const copy=writer(ctx);
  const tall=h>w;
  const cx=tall?w/2:w*.744,cy=tall?h*.324:h*.48;
  const radius=tall?w*.305:h*.286;
  const accent=color(colors[3],'#ffffff',.33);
  const white=color(colors[4],'#ffffff',.7);
  const bg=ctx.createLinearGradient(0,h,w,0);
  bg.addColorStop(0,color(colors[0],'#04060f',.82));
  bg.addColorStop(1,color(colors[1],'#080b13',.7));
  const glow=ctx.createRadialGradient(cx,cy,0,cx,cy,radius*1.8);
  glow.addColorStop(0,colors[2]+'66');glow.addColorStop(1,colors[2]+'00');
  const tx=tall?cx:w*.071,align=tall?'center':'left',tw=tall?w*.82:w*.44;
  return frame=>{
    if(!Number.isInteger(frame)||frame<0||frame>=frames)throw new Error('Choose a frame in the film.');
    const shot=shots.find(row=>frame<row.end);
    const local=frame-shot.start;
    const clock=mode==='paper'?Math.floor(frame/3)*3/fps:frame/fps;
    const enter=ease(local/Math.min(11,(shot.end-shot.start)*.42));
    ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
    ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    ctx.save();
    ctx.translate(cx,cy);
    for(let n=0;n<3;n++){
      ctx.beginPath();ctx.ellipse(0,0,radius*(1.32+n*.11),radius*(.94+n*.16),-.54+n*.24+clock*.04,0,tau);
      ctx.strokeStyle=colors[4]+'48';ctx.lineWidth=1.15;ctx.stroke();
    }
    for(let i=0;i<64;i++){
      const angle=tau*i/64+.12*clock;
      const distance=radius*(1.1+(i*53%47)/57);
      const size=1.3+1.4*(i%4)/3;
      ctx.fillStyle=i%9===0?accent:'#ffffff58';
      ctx.fillRect(distance*Math.sin(angle),distance*Math.cos(angle),size,size);
    }
    ctx.translate(0,Math.sin(clock*1.8)*9+12*(1-enter));
    const scale=radius*(.88+.12*enter);
    ctx.scale(scale,scale);crystal(ctx,colors,shot.index,clock,mode);ctx.restore();
    const lower=tall?h*.687:h*.467;
    ctx.save();
    ctx.translate(0,12*(1-enter));
    ctx.globalAlpha=.76+.24*enter;
    copy(shot.kicker.toUpperCase(),tx,lower-(tall?135:137),tw,26,1,690,accent,align);
    copy(shot.heading,tx,lower,tw,tall?70:78,3,760,white,align);
    copy(shot.detail,tx,lower+(tall?145:146),tw,35,2,570,white,align);
    ctx.restore();
    const units=shots.length,gap=7,left=w*.072,span=(w-left*2-gap*(units-1))/units;
    for(const [i,row] of shots.entries()){
      const x=left+i*(span+gap),y=h*(tall?.915:.916);
      ctx.fillStyle='#ffffff29';ctx.fillRect(x,y,span,5);
      ctx.fillStyle=accent;
      ctx.fillRect(x,y,span*Math.max(0,Math.min(1,(frame-row.start+1)/(row.end-row.start))),5);
    }
    return canvas;
  };
}
