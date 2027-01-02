import {through,outline,steps} from './flights.mjs';
import {compile} from './navigation.mjs';

const sea='#0f1e24',ice='#91dece',gold='#ffc66e',grey='#a4b9bc';
function path(c,list,fill,line,width=2){
  c.beginPath();
  for(const [x,y] of list)c.lineTo(x,y);
  if(fill){c.closePath();c.fillStyle=fill;c.fill();}
  if(line){c.lineWidth=width;c.strokeStyle=line;c.stroke();}
}
function text(c,value,x,y,color=grey,size=24,align='left'){
  c.font='500 '+size+'px ui-monospace, monospace';
  c.textAlign=align;c.fillStyle=color;c.fillText(value,x,y);
}
function clear(canvas){
  const c=canvas.getContext('2d');
  c.fillStyle=sea;
  c.fillRect(0,0,canvas.width,canvas.height);
  return c;
}
function fit(canvas,plan){
  const pts=plan.floors.flatMap(f=>f.points);
  const extent=i=>[Math.min(...pts.map(p=>p[i])),Math.max(...pts.map(p=>p[i]))];
  const [l,r]=extent(0),[b,t]=extent(1),cx=(l+r)/2,cy=(b+t)/2;
  const w=canvas.width,h=canvas.height,s=Math.min((w-104)/(r-l),(h-124)/(t-b));
  function point([x,n]){return [w/2+(x-cx)*s,h/2+(cy-n)*s];}
  function pick({clientX,clientY}){
    const box=canvas.getBoundingClientRect(),ratio=Math.min((box.width-2)/w,(box.height-2)/h);
    const x=(clientX-box.left-box.width/2)/ratio,y=(clientY-box.top-box.height/2)/ratio;
    if(Math.abs(x)>w/2||Math.abs(y)>h/2)return;
    return [cx+x/s,cy-y/s].map(n=>Math.round(n*10)/10);
  }
  return {point,pick,w,h,s};
}

export function landingMap(canvas,plan,flight,other,choose,marks=[]){
  const c=clear(canvas),{point,pick,w,h,s}=fit(canvas,plan);
  const polygon=(pts,...styles)=>path(c,pts.map(point),...styles);
  const grid=10**Math.ceil(Math.log10(31/s));
  const start=point([0,0]),size=grid*s;
  for(let x=start[0]%size;x<w;x+=size)path(c,[[x,0],[x,h]],null,'#26363d',1.5);
  for(let y=start[1]%size;y<h;y+=size)path(c,[[0,y],[w,y]],null,'#26363d',1.5);
  for(const f of plan.floors)polygon(f.points,'#34636677','#66999a',3);
  for(const part of compile(plan).parts){
    const v=part.kind;
    if(v==='lintel'&&part.base>1.8)continue;
    const box=outline({center:part.center,heading:-part.angle},part.width/2,part.depth/2);
    polygon(box,v==='prop'?'#477e83':v==='pane'?ice:'#d2dfde',v==='prop'?'#79aaaf':null);
  }
  if(other)polygon(outline(other),'#8693963a',grey,3);
  const half=flight.run/2;
  const at=(x,z)=>point(through(flight,x,z));
  const good=flight.run>=2.4&&flight.run<=12&&flight.rise>=2.4&&flight.rise<=6&&Math.abs(flight.heading)<=360;
  if(good){
    c.setLineDash([10,8]);
    polygon(outline(flight,.81,half+.94),'#ffc66e0a',gold,2.2);
    c.setLineDash([]);
    polygon(outline(flight),'#ad652ecc',gold,3.5);
    const count=Math.min(40,steps(flight));
    for(let k=1;k<count;k++){
      const n=-half+flight.run*k/count;
      path(c,[at(-.74,n),at(.74,n)],null,'#ffd69c9c',1.8);
    }
    const draw=(pts,color,width)=>path(c,pts.map(([x,n])=>at(x,n)),null,color,width);
    for(const [color,width] of [[sea,12],[gold,6]]){
      draw([[0,-half+.2],[0,half-.1]],color,width);
      draw([[-.34,half-.55],[0,half-.1],[.34,half-.55]],color,width);
    }
    c.beginPath();c.arc(...at(0,0),10,0,Math.PI*2);
    c.fillStyle=gold;c.fill();c.lineWidth=4;c.strokeStyle=sea;c.stroke();
  }
  for(const mark of marks){
    c.beginPath();c.arc(...point(mark),16,0,Math.PI*2);
    c.lineWidth=10;c.strokeStyle=sea;c.stroke();
    c.lineWidth=5;c.strokeStyle='#80cdff';c.stroke();
  }
  path(c,[[w-37,23],[w-25,60],[w-37,54],[w-49,60]],ice);
  text(c,'N',w-37,88,ice,23,'center');
  const metres=grid*s>175?grid/2:grid;
  path(c,[[23,h-35],[23,h-24],[23+metres*s,h-24],[23+metres*s,h-35]],null,grey,3);
  text(c,Number(metres.toPrecision(3))+' m',37+metres*s,h-17);
  canvas.onclick=e=>{const p=pick(e);if(p)choose(p);};
}

// Architecture section in elevation. Horizontal and vertical use one scale.
export function section(canvas,f){
  const c=clear(canvas);
  const count=steps(f);
  if(!Number.isFinite(count)||count<1||count>36||!(f.run>0)||f.run>12){
    text(c,'Check stair dimensions',26,54);return;
  }
  const s=Math.min(424/f.run,151/f.rise),l=310-s*f.run/2,y=217;
  text(c,count+' STEPS',26,39,ice,22);
  text(c,(100*f.rise/count).toFixed(1)+' cm rise',592,39,grey,22,'right');
  const x=k=>l+s*f.run*k/count,h=k=>y-s*f.rise*k/count;
  path(c,[[30,y],[l,y],[x(count),h(count)],[590,h(count)]],null,'#d2e5e8',5);
  for(let k=0;k<count;k++){
    path(c,[[x(k),h(k)],[x(k),h(k+1)],[x(k+1),h(k+1)]],null,gold,3);
  }
  path(c,[[l,y-26],[x(count),h(count)-26]],null,ice,3);
  path(c,[[l,239],[l,245],[x(count),245],[x(count),239]],null,grey,2);
  text(c,'0 m',28,y-14);
  text(c,f.rise.toFixed(2)+' m',589,h(count)+36,ice,22,'right');
}
