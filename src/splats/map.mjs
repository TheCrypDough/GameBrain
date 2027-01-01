import {profile,ground} from './grade.mjs';
import {landings,levelLabel,levelOf,onLevel} from './storeys.mjs';

function levelPath(ctx,project,plan,path,m,anchor){
  let begin=true;
  ctx.beginPath();ctx.lineWidth=5;ctx.strokeStyle='#ffd18a';
  for(const p of path.images){
    if(p.riding||m!==levelOf(p)){begin=true;continue;}
    if(begin)ctx.moveTo(...project(p));else ctx.lineTo(...project(p));
    begin=false;
  }
  ctx.stroke();
  if(!m)slopes(ctx,project,plan.climbs);
  segments(ctx,project,onLevel(plan.walls,m),anchor);
  for(const {a,b} of landings(plan.stops)){
    if(m!==levelOf(a)&&m!==levelOf(b))continue;
    const [x,y]=project(m===levelOf(a)?a:b);
    ctx.fillStyle='#ffc673';ctx.fillRect(x-27,y-27,54,54);
    ctx.fillStyle='#392920';ctx.fillRect(x-21,y-21,42,42);
    ctx.fillStyle='#ffdc96';ctx.font='bold 30px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText((m===levelOf(a)?levelOf(b):levelOf(a))>m?'↑':'↓',x,y);
  }
}

function slopes(ctx,project,climbs=[]){
  if(!climbs.length)return;
  ctx.save();
  for(const c of climbs){
    const {run,half,end,edge,u,v}=profile(c);
    const point=(along,side)=>project({east:c.east+u*along+v*side,north:c.north+v*along-u*side});
    const box=(width,length)=>{
      ctx.beginPath();
      ctx.moveTo(...point(0,-width));ctx.lineTo(...point(0,width));
      ctx.lineTo(...point(length,width));ctx.lineTo(...point(length,-width));ctx.closePath();
    };
    ctx.strokeStyle='#bea3ff';ctx.lineWidth=2;ctx.setLineDash([6,7]);
    box(half+edge,end+edge);ctx.stroke();
    ctx.setLineDash([]);ctx.fillStyle='#b687ff42';
    box(half,end);ctx.fill();ctx.stroke();
    ctx.beginPath();
    for(let i=1;i<=c.steps;i+=Math.ceil(c.steps/24)){
      ctx.moveTo(...point(run*i/c.steps,-half));ctx.lineTo(...point(run*i/c.steps,half));
    }
    ctx.stroke();
    const tip=Math.min(half*.65,run*.24);
    ctx.strokeStyle='#ebdaff';ctx.lineWidth=5;
    ctx.beginPath();ctx.moveTo(...point(0,0));ctx.lineTo(...point(run,0));
    ctx.moveTo(...point(run-tip,-tip));ctx.lineTo(...point(run,0));ctx.lineTo(...point(run-tip,tip));ctx.stroke();
  }
  ctx.restore();
}

function segments(ctx,project,walls=[],anchor) {
  ctx.save();
  ctx.strokeStyle='#7ae8d9';ctx.lineWidth=7;ctx.lineCap='round';
  ctx.beginPath();
  for(const [east,north,x,y] of walls){
    ctx.moveTo(...project({east,north}));ctx.lineTo(...project({east:x,north:y}));
  }
  ctx.stroke();
  if(anchor){
    ctx.beginPath();ctx.arc(...project(anchor),13,0,2*Math.PI);
    ctx.fillStyle='#7ae8d9';ctx.fill();
    ctx.strokeStyle='#132a35';ctx.lineWidth=4;ctx.stroke();
  }
  ctx.restore();
}

// Follow the player even when they walk beyond the fixed capture bounds.
export function compass(canvas) {
  const ctx=canvas.getContext('2d'),{width:w,height:h}=canvas,s=w/14;
  const original=canvas.getAttribute('aria-label');
  return function show(plan,path,p,views) {
    if(p.level)canvas.setAttribute('aria-label','North up. Floor '+levelLabel(p.level)+'. Amber squares mark lifts.');
    else if(plan.climbs?.length)canvas.setAttribute('aria-label','North up. Ground +'+ground(plan.climbs,p.east,p.north).toFixed(2)+' m. Violet arrows point uphill.');
    else if(original)canvas.setAttribute('aria-label',original);
    const xy=pt=>[w/2+(pt.east-p.east)*s,h/2-(pt.north-p.north)*s];
    ctx.fillStyle='#0b1221';ctx.fillRect(0,0,w,h);
    ctx.beginPath();ctx.lineWidth=1;ctx.strokeStyle='#2b4258';
    for(let i=-8;i<=8;i++){
      const x=w/2+(Math.floor(p.east)+i-p.east)*s,y=h/2-(Math.floor(p.north)+i-p.north)*s;
      ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.moveTo(0,y);ctx.lineTo(w,y);
    }
    ctx.stroke();
    levelPath(ctx,xy,plan,path,levelOf(p));
    ctx.fillStyle='#fff2cf';ctx.textAlign='center';ctx.font='bold 39px sans-serif';
    for(const v of views){if(levelOf(v)!==levelOf(p))continue;ctx.beginPath();ctx.arc(...xy(v),10,0,Math.PI*2);ctx.fill();}
    ctx.save();ctx.translate(w/2,h/2);ctx.rotate(p.heading*Math.PI/180);
    ctx.fillStyle='#87fbef';ctx.lineWidth=6;ctx.strokeStyle='#001c21';
    ctx.beginPath();ctx.moveTo(0,-37);ctx.lineTo(25,23);ctx.lineTo(0,13);ctx.lineTo(-25,23);
    ctx.closePath();ctx.stroke();ctx.fill();ctx.restore();
    ctx.fillStyle='#0b1221';ctx.fillRect(8,6,91,58);ctx.fillStyle='#fff';ctx.fillText('N ↑',54,49);
  };
}

// Cache the overhead projection. Only the line and lens move during playback.
export function mapView(canvas) {
  const {width:w,height:h}=canvas,ctx=canvas.getContext('2d');
  const bg=document.createElement('canvas');
  bg.width=w;bg.height=h;
  const c=bg.getContext('2d');
  let scale,source;
  const project=p=>[w/2+p.east*scale,h/2-p.north*scale];
  function use(model,stops){
    const [x,,z]=model.size;
    const sx=Math.max(.01,x/2,...stops.map(p=>Math.abs(p.east)));
    const sz=Math.max(.01,z/2,...stops.map(p=>Math.abs(p.north)));
    const s=Math.min((w-76)/(sx*2),(h-76)/(sz*2));
    if(source===model&&s===scale)return;
    scale=s;
    source=model;
    c.fillStyle='#091123';c.fillRect(0,0,w,h);
    c.fillStyle='#89c3da35';
    for(let i=0;i<model.data.length;i+=16){
      const x=w/2+model.data[i]*s,y=h/2+model.data[i+2]*s;
      if(x>=0&&x<w&&y>=0&&y<h)c.fillRect(x,y,2,2);
    }
    c.strokeStyle='#dcdcff40';
    c.beginPath();c.moveTo(w/2,16);c.lineTo(w/2,h-16);c.moveTo(16,h/2);c.lineTo(w-16,h/2);c.stroke();
    c.textAlign='left';c.font='bold 23px sans-serif';c.fillStyle='#dceaf4';c.fillText('N ↑',16,32);
    const m=10**Math.floor(Math.log10(.3*w/scale));
    const length=Math.floor(.3*w/(m*scale))*m;
    const label=Number(length.toPrecision(3))+' m';
    c.fillStyle='#081429da';c.fillRect(6,h-62,Math.max(c.measureText(label).width+27,length*s+24),54);
    c.fillStyle='#dceaf4';c.fillText(label,16,h-30);c.fillRect(16,h-21,length*s,3);
  }
  function show(plan,path,index,frame,anchor){
    ctx.drawImage(bg,0,0);
    const pose=path.images[frame];
    const [u,v]=project(pose);
    const r=(pose.heading-90)*Math.PI/180;
    const fov=pose.fov*Math.PI/360;
    ctx.beginPath();ctx.moveTo(u,v);ctx.arc(u,v,135,r-fov,r+fov);ctx.closePath();
    ctx.fillStyle='#ffd98538';ctx.fill();
    ctx.lineCap='round';
    const level=levelOf(plan.stops[index]);
    levelPath(ctx,project,plan,path,level,anchor);
    ctx.font='bold 24px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    for(let j=1;j<=plan.stops.length;j++){
      const i=(j+index)%plan.stops.length;
      if(levelOf(plan.stops[i])!==level)continue;
      const [x,y]=project(plan.stops[i]);
      ctx.beginPath();ctx.arc(x,y,22,0,2*Math.PI);
      ctx.fillStyle=i===index?'#ffcf81':'#f3f2ea';ctx.fill();
      ctx.strokeStyle='#14182d';ctx.lineWidth=3;ctx.stroke();
      ctx.fillStyle='#071329';ctx.fillText(String(i+1),x,y+1);
    }
    if(!path.stops.includes(frame)){
      ctx.beginPath();ctx.arc(u,v,8,0,2*Math.PI);ctx.fillStyle='#04ffe2';ctx.fill();ctx.stroke();
    }
  }
  function point(event,marks,index){
    const b=canvas.getBoundingClientRect();
    const x=(event.clientX-b.left)*w/b.width,y=(event.clientY-b.top)*h/b.height;
    let near=-1,distance=26;
    marks.forEach((p,i)=>{
      if(levelOf(p)!==levelOf(marks[index]))return;
      const [a,b]=project(p),d=Math.hypot(x-a,y-b);
      if(d<distance){near=i;distance=d;}
    });
    return {near,east:(x-w/2)/scale,north:(h/2-y)/scale};
  }
  return {point,use,show};
}
