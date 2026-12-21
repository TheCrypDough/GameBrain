export const violet='#e3b4ff';
export const gold='#ffda81',teal='#91f8df',ink='#102529',orange='#ff8d5b';
export function path(c,points,color,width,dash=[]){
  if(points.length<2)return;
  c.beginPath();
  points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
  c.lineJoin='round';c.lineCap='round';
  c.setLineDash(dash);
  c.strokeStyle=ink;c.lineWidth=width+2;c.stroke();
  c.strokeStyle=color;c.lineWidth=width;c.stroke();
  c.setLineDash([]);
}
export function target(c,[x,y],tag,color,r=12,ghost=false){
  c.save();c.translate(x,y);c.beginPath();
  c.arc(0,0,r,0,Math.PI*2);
  c.lineWidth=4;c.strokeStyle=ink;c.stroke();
  c.lineWidth=2;c.strokeStyle=color;c.stroke();
  if(!ghost){
    for(const [u,v] of [[0,-1],[1,0],[0,1],[-1,0]])
      path(c,[[u*3,v*3],[u*(r+4),v*(r+4)]],color,1.4);
  }
  if(tag){
    c.font='bold 15px sans-serif';
    c.lineWidth=4;c.strokeStyle=ink;c.fillStyle=color;
    const tx=x+32>c.canvas.clientWidth&&c.canvas.clientWidth?-r-15:r+6,ty=y<20?18:-6;
    c.strokeText(tag,tx,ty);c.fillText(tag,tx,ty);
  }
  c.restore();
}
export function plot(canvas,{plan,frame}){
  const c=canvas.getContext('2d'),{width:w,height:h}=canvas;
  const p=plan.floors[0].points;
  const points=[...p,...frame.edges.flat()];
  const mid=k=>{
    const lo=Math.min(...points.map(v=>v[k])),hi=Math.max(...points.map(v=>v[k]));
    return {a:(lo+hi)/2,d:hi-lo};
  };
  const x=mid(0),y=mid(1),s=Math.min((w-106)/x.d,(h-94)/y.d);
  const local=([e,n])=>[w/2+(e-x.a)*s,h/2-(n-y.a)*s];
  const pos=v=>local([v.east,v.north]);
  c.fillStyle='#0b1a1f';c.fillRect(0,0,w,h);
  for(let i=15;i<w;i+=20)for(let j=15;j<h;j+=20){
    c.fillStyle='#2c474b';c.fillRect(i,j,2,2);
  }
  path(c,[...p,p[0]].map(local),'#b2c6c6',3,[9,10]);
  for(const edge of frame.edges)path(c,edge.map(local),orange,7);
  for(const box of frame.objects)path(c,[...box.corners,box.corners[0]].map(local),violet,4);
  path(c,plan.stops.map(pos),teal,3);
  for(const stop of plan.stops)target(c,pos(stop),'',teal,5,true);
  path(c,frame.marks.slice(0,2).map(pos),gold,3);
  frame.marks.forEach((v,i)=>target(c,pos(v),'ABC'[i],gold,10));
  const [e,n]=pos(plan.start),a=plan.start.heading*Math.PI/180;
  c.save();c.translate(e,n);c.rotate(a);
  c.fillStyle=teal;c.beginPath();c.moveTo(0,-21);c.lineTo(11,10);c.lineTo(0,5);c.lineTo(-11,10);c.closePath();c.fill();
  c.restore();
}
