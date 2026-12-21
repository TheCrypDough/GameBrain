import { degree } from './geometry.mjs';
import { compile,follow } from './navigation.mjs';

// A fully navigable 2D view uses the same compass, solids, marks and
// footprints as the GPU views. No textures or WebGL context required.
export function planView(canvas,plan){
  const ctx=canvas.getContext('2d');
  const {parts}=compile(plan),route=follow(plan);
  const points=[...plan.floors.flatMap(f=>f.points),...plan.walls.flatMap(w=>[w.a,w.b]),
    ...plan.props.map(v=>v.at),...[plan.start,...plan.stops].map(v=>[v.east,v.north])];
  const xx=points.map(p=>p[0]),yy=points.map(p=>p[1]);
  const l=Math.min(...xx),r=Math.max(...xx),t=Math.max(...yy),b=Math.min(...yy);
  const mx=(l+r)/2,my=(t+b)/2;
  return (pose,w,h)=>{
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const room=Math.max(5,r-l),depth=Math.max(5,t-b);
    const extra=Math.max(0,Math.abs(pose.east-mx)-room/2,Math.abs(pose.north-my)-depth/2);
    const scale=Math.min(.8*w/(room+2*extra+1),.6*h/(depth+2*extra+1));
    const unit=1/scale;
    const line=(points,closed=false)=>{
      ctx.beginPath();for(const [x,y] of points)ctx.lineTo(x,y);
      if(closed)ctx.closePath();
    };
    ctx.save();
    ctx.fillStyle='#10272e';ctx.fillRect(0,0,w,h);
    ctx.translate(w/2,h/2);ctx.scale(scale,-scale);ctx.translate(-mx,-my);
    ctx.strokeStyle='#26434b';ctx.lineWidth=unit;
    const step=Math.max(1,Math.ceil(20*unit)),dx=w/scale/2,dy=h/scale/2;
    for(let i=Math.floor((mx-dx)/step);i*step<mx+dx;i++){
      line([[i*step,my-dy],[i*step,my+dy]]);ctx.stroke();
    }
    for(let i=Math.floor((my-dy)/step);i*step<my+dy;i++){
      line([[mx-dx,i*step],[mx+dx,i*step]]);ctx.stroke();
    }
    for(const f of plan.floors){
      line(f.points,true);ctx.fillStyle='#314a4e';ctx.fill();
      ctx.strokeStyle='#6b8382';ctx.stroke();
    }
    for(const p of parts){
      if(p.kind==='lintel'||p.kind==='sill')continue;
      ctx.save();
      ctx.translate(...p.center);ctx.rotate(p.angle*degree);
      const pane=p.kind==='pane',depth=Math.max(p.depth,(pane?3:1.5)*unit);
      ctx.fillStyle=pane?'#6ed3de':p.kind==='prop'?'#a18a69':'#f0e9d5';
      ctx.fillRect(-p.width/2,-depth/2,p.width,depth);
      ctx.restore();
    }
    if(route.length){
      ctx.strokeStyle='#eaba7c';ctx.lineWidth=unit*1.8;ctx.setLineDash([4*unit,6*unit]);
      line(route.map(p=>[p.east,p.north]));ctx.stroke();ctx.setLineDash([]);
    }
    const size=Math.max(.28,unit*6.5),a=pose.fov*degree/2;
    ctx.translate(pose.east,pose.north);ctx.rotate(-pose.heading*degree);
    const glow=ctx.createRadialGradient(0,0,0,0,0,size*9);
    glow.addColorStop(0,'#ffca77af');glow.addColorStop(1,'#ffca7700');
    ctx.beginPath();ctx.moveTo(0,0);
    ctx.arc(0,0,size*9,Math.PI/2-a,Math.PI/2+a);ctx.closePath();
    ctx.fillStyle=glow;ctx.fill();
    ctx.beginPath();ctx.arc(0,0,size,0,Math.PI*2);ctx.fillStyle='#ffd389';ctx.fill();
    ctx.lineWidth=unit*2;ctx.strokeStyle='#10272e';ctx.stroke();
    line([[0,0],[0,size*1.85]]);ctx.strokeStyle='#fff6df';ctx.stroke();
    ctx.restore();
  };
}
