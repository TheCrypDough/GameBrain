import {local,rotate,plus,degree} from './geometry.mjs';

const mint='#95efc7',gold='#ffca7c',ink='#0f2028';
export function diagram(canvas,pair){
  const ctx=canvas.getContext('2d'),{width:w,height:h}=canvas;
  ctx.clearRect(0,0,w,h);ctx.fillStyle=ink;ctx.fillRect(0,0,w,h);
  if(!pair)return;
  const {plan,added,review,frame}=pair;
  const steps=plan.stops.map(v=>[v.east,v.north]);
  const corners=v=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>plus(v.at,rotate([x*v.width/2,y*v.depth/2],v.angle)));
  const points=[...plan.walls.flatMap(w=>[w.a,w.b]),...plan.floors.flatMap(f=>f.points),
    ...plan.props.flatMap(corners),...steps];
  const bounds=[0,1].map(i=>[Math.min(...points.map(p=>p[i])),Math.max(...points.map(p=>p[i]))]);
  const [[x1,x2],[y1,y2]]=bounds;
  const s=Math.min((w-144)/(x2-x1),(h-140)/(y2-y1));
  const pix=([x,y])=>[w/2+(x-(x1+x2)/2)*s,h/2-(y-(y1+y2)/2)*s];
  const ids=new Set([...added.walls,...added.floors,...added.props].map(v=>v.id));
  const tint=item=>ids.has(item.id)?gold:mint;
  function line(a,b,color,size){
    ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=color;ctx.lineWidth=size;ctx.stroke();
  }
  function shape(points,color){
    ctx.fillStyle=color;ctx.beginPath();points.forEach(p=>ctx.lineTo(...pix(p)));ctx.closePath();ctx.fill();
  }
  for(let x=0;x<w;x+=40)line([x,0],[x,h],'#182b33',2);
  for(let y=0;y<h;y+=40)line([0,y],[w,y],'#182b33',2);
  for(const f of plan.floors)shape(f.points,tint(f)+'26');
  for(const v of plan.props)shape(corners(v),tint(v)+'a0');
  for(const wall of plan.walls){
    let start=wall.a;
    const color=tint(wall);
    const size=Math.max(5,wall.thickness*s);
    for(const gap of wall.openings){
      const l=local(wall,gap.center-gap.width/2),r=local(wall,gap.center+gap.width/2);
      line(pix(start),pix(l),color,size);
      if(gap.kind==='window')line(pix(l),pix(r),'#9ecbeb',3);
      start=r;
    }
    line(pix(start),pix(wall.b),color,size);
  }
  const [a,b]=steps.map(pix),color=review.pass?'#f9fbeb':'#ff947c';
  const angle=plan.start.heading*degree;
  const arrow=[Math.sin(angle),-Math.cos(angle)];
  ctx.setLineDash([12,9]);line(a,b,color,6);ctx.setLineDash([]);
  const dot=(p,fill,size)=>{
    ctx.fillStyle=fill;ctx.beginPath();ctx.arc(...p,size,0,Math.PI*2);ctx.fill();
  };
  dot(a,color,12);dot(a,ink,6);
  const end=plus(b,arrow.map(v=>v*3));
  for(const n of [-1,1])line(end,plus(end,rotate(arrow,n*145).map(v=>v*25)),color,7);
  const [cx,cy]=pix(frame.to);
  ctx.strokeStyle=color;ctx.lineWidth=3;ctx.beginPath();ctx.arc(cx,cy,24,0,Math.PI*2);ctx.stroke();
  ctx.fillStyle='#d1ded9';ctx.font='600 22px system-ui';ctx.textAlign='left';ctx.fillText('N ↑',22,35);
  const unit=[1,2,5,10,20,50,100,200].find(k=>s*k>=70)??200;
  const n=unit*s;
  line([24,h-24],[24+n,h-24],'#d1ded9',4);
  ctx.fillText(unit+' m',24,h-38);
}
