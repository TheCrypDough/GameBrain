function line(ctx,path,color,width=3){
  ctx.beginPath();
  for(const p of path)ctx.lineTo(...p);
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}

export function routeMap(c,{walls,floors,props,views,parts=[]}){
  const ctx=c.getContext('2d');
  const {width:w,height:h}=c;
  const path=views.map(v=>[v.eye[0],-v.eye[2]]);
  const points=[...path,...walls.flatMap(v=>[v.a,v.b]),...floors.flatMap(f=>f.points),...props.map(v=>v.at),...parts.flatMap(v=>[v.min,v.max])];
  const span=axis=>{
    const values=points.map(p=>p[axis]),a=Math.min(...values),b=Math.max(...values);
    return [(a+b)/2,Math.max(2,b-a)];
  };
  const [cx,dx]=span(0),[cy,dy]=span(1);
  const s=Math.min((w-128)/dx,(h-108)/dy);
  const xy=([e,n])=>[w*.5+(e-cx)*s,h*.5-(n-cy)*s];
  const track=path.map(xy);
  return (i,part)=>{
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle='#172526';
    for(let x=18;x<w;x+=22)for(let y=18;y<h;y+=22)ctx.fillRect(x,y,3,3);
    ctx.fillStyle='#233538';
    for(const f of floors){
      ctx.beginPath();
      f.points.forEach(p=>ctx.lineTo(...xy(p)));
      ctx.fill();
    }
    for(const p of props){
      ctx.save();ctx.translate(...xy(p.at));ctx.rotate(-p.angle*Math.PI/180);
      ctx.fillStyle='#47605e';ctx.fillRect(-p.width*s/2,-p.depth*s/2,p.width*s,p.depth*s);
      ctx.restore();
    }
    for(const v of walls){
      const a=xy(v.a),b=xy(v.b),d=Math.hypot(b[0]-a[0],b[1]-a[1]);
      const at=x=>a.map((v,i)=>v+(b[i]-v)*s*x/d);
      const stroke=Math.max(3.5,s*v.thickness);
      let start=a;
      for(const door of v.openings){
        const left=at(door.center-door.width/2),right=at(door.center+door.width/2);
        line(ctx,[start,left],'#adc7c0',stroke);
        if(door.kind==='window')line(ctx,[left,right],'#78c9f6',3);
        start=right;
      }
      line(ctx,[start,b],'#adc7c0',stroke);
    }
    const shot=views[i],[px,py]=track[i];
    line(ctx,track,'#8de7c7',4);
    line(ctx,track.slice(0,i+1),'#fffdeb',4);
    const r=132,rot=(shot.heading-90)*Math.PI/180,a=shot.horizontalFov*Math.PI/360;
    ctx.beginPath();ctx.moveTo(px,py);ctx.arc(px,py,r,rot-a,rot+a);ctx.closePath();
    ctx.fillStyle='#ffbe4461';ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#f4c878';ctx.stroke();
    ctx.fillStyle='#f4c878';ctx.beginPath();ctx.arc(px,py,12,0,2*Math.PI);ctx.fill();
    if(part){
      const [x,a]=xy(part.min),[b,y]=xy(part.max),[cx,cy]=xy(part.pivot);
      ctx.strokeStyle='#a8efcd';ctx.lineWidth=5;
      ctx.strokeRect(x,y,Math.max(2,b-x),Math.max(2,a-y));
      ctx.fillStyle='#102426';ctx.beginPath();ctx.arc(cx,cy,12,0,Math.PI*2);ctx.fill();ctx.stroke();
      line(ctx,[[cx-23,cy],[cx+23,cy]],'#a8efcd');
      line(ctx,[[cx,cy-23],[cx,cy+23]],'#a8efcd');
    }
    ctx.fillStyle='#f4c878';ctx.font='600 26px system-ui';ctx.fillText('N ↑',18,37);
  };
}
