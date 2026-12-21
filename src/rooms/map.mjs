import { area,bearing,clamp,contains,degree,local,minus,ontoPlan,projection,range,rotate } from './geometry.mjs';
import { furniture } from './plan.mjs';

const loc=v=>[v.east,v.north];
const mint='#a6f0ca',gold='#ffd084',paper='#f2f3e7',blue='#7acee5';
const metres=x=>Number(x.toFixed(2))+' m';
export function pick(plan,point,tolerance,wallOnly=false){
  if(!wallOnly){
    const item=plan.props.findLast(v=>{
      const [x,n]=rotate(minus(point,v.at),-v.angle);
      return Math.abs(x)<=v.width/2+.05&&Math.abs(n)<=v.depth/2+.05;
    });
    if(item)return {id:item.id};
  }
  let best;
  for(const w of plan.walls){
    const [x,y]=projection(w,point);
    if(Math.abs(y)>w.thickness/2+tolerance||x< -tolerance||x>range(w.a,w.b)+tolerance)continue;
    if(best&&best.distance<=Math.abs(y))continue;
    const o=!wallOnly&&w.openings.find(o=>Math.abs(o.center-x)<o.width/2);
    best={id:o?.id||w.id,distance:Math.abs(y),x};
  }
  if(!best&&!wallOnly){
    const floor=plan.floors.findLast(f=>contains(f.points,...point));
    if(floor)return {id:floor.id};
  }
  return best;
}
export function mapView(canvas){
  const c=canvas.getContext('2d');
  let width=1,height=1,scale=28,center=[0,0],fitNext=true;
  const screen=([x,n])=>[width/2+(x-center[0])*scale,height/2-(n-center[1])*scale];
  const world=(x,y)=>[center[0]+(x-width/2)/scale,center[1]-(y-height/2)/scale];
  function fit(plan){
    const points=[...plan.walls.flatMap(w=>[w.a,w.b]),...plan.props.map(v=>v.at),
      ...plan.floors.flatMap(f=>f.points),...plan.stops.map(loc),loc(plan.start)];
    if(plan.sheet)for(const u of [0,1])for(const v of [0,1])points.push(ontoPlan(plan.sheet,[u,v]));
    if(points.length===1)points.push([-5,-4],[5,7]);
    let distance=0;
    center=[0,1].map(k=>{
      const v=points.map(p=>p[k]),min=Math.min(...v),max=Math.max(...v);
      distance=Math.max(distance,(max-min+2.3)/(k?height:width));
      return (min+max)/2;
    });
    scale=clamp(1/distance,.15,92);
  }
  function shape(points,stroke,weight=1,fill,closed=false){
    c.beginPath();
    points.forEach((p,i)=>i?c.lineTo(...screen(p)):c.moveTo(...screen(p)));
    if(closed)c.closePath();
    if(fill){c.fillStyle=fill;c.fill();}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=weight;c.stroke();}
  }
  function line(a,b,col,w=1){shape([a,b],col,w);}
  function dot(p,color,r){
    c.fillStyle=color;c.beginPath();c.arc(...screen(p),r,0,Math.PI*2);c.fill();
  }
  function tag(p,label,col,deg=0,offset=0){
    const [x,y]=screen(p);
    c.save();c.translate(x,y);c.rotate(-deg*degree);c.translate(0,offset);
    c.font='600 12px system-ui';c.textAlign='center';c.textBaseline='middle';
    const w=c.measureText(label).width;
    c.fillStyle='#0f2029ee';c.fillRect(-w/2-5,-9,w+10,18);
    c.fillStyle=col;c.fillText(label,0,0);c.restore();
  }
  function grid(){
    const unit=10**Math.floor(Math.log10(76/scale)),step=unit*scale<22?unit*4:unit;
    const [x,y]=world(0,height),[u,v]=world(width,0);
    for(let j=Math.ceil(x/step);j<=u/step;j++)line([j*step,y],[j*step,v],j?'#273a40':'#425a61');
    for(let j=Math.ceil(y/step);j<=v/step;j++)line([x,j*step],[u,j*step],j?'#273a40':'#425a61');
    return step;
  }
  function compass(step){
    c.fillStyle=paper;c.textAlign='left';c.textBaseline='middle';c.font='600 12px system-ui';
    const base=height-34;
    c.fillStyle='#10222bea';c.fillRect(5,base-11,step*scale+20,41);c.fillStyle=paper;
    c.fillText(metres(step),15,base);
    c.fillRect(15,base+12,step*scale,1.5);c.fillRect(15,base+9,1.5,7);c.fillRect(15+step*scale,base+9,1.5,7);
    c.fillText('N',width-27,18);
    c.beginPath();c.moveTo(width-22,30);c.lineTo(width-28,47);c.lineTo(width-22,43);c.lineTo(width-16,47);c.fill();
  }
  function camera(p,chosen,text){
    const pos=loc(p),a=chosen?gold:mint;
    const r=chosen?27:19,t=p.heading*degree;
    const [x,y]=screen(pos);
    c.fillStyle=chosen?'#ffe59a56':'#6df9cd44';
    c.beginPath();c.moveTo(x,y);c.arc(x,y,r,t-2.14,t-1);c.fill();
    dot(pos,'#10212c',chosen?8:6);dot(pos,a,chosen?5:3.8);
    if(text)tag(pos,text,a,0,16);
  }
  function overlay(sheet,image){
    if(image){
      c.save();c.translate(...screen(sheet.center));c.rotate(-sheet.angle*degree);
      const w=sheet.width*scale,h=w/sheet.aspect;
      c.globalAlpha=.66;c.drawImage(image,-w/2,-h/2,w,h);c.restore();
    }
    if(sheet.measure){
      const {a,b,metres:m}=sheet.measure,u=ontoPlan(sheet,a),v=ontoPlan(sheet,b);
      line(u,v,blue,2);dot(u,blue,3);dot(v,blue,3);tag(u,metres(m),blue,0,-14);
    }
  }
  function draw({plan,id,dots,hover,tool,photo,frame,viewport,focus}){
    const [W,H]=viewport||[canvas.clientWidth,canvas.clientHeight];
    if(!W||!H)return;
    const ratio=viewport?1:Math.min(2,devicePixelRatio||1);
    width=W;height=H;
    if(canvas.width!==Math.round(W*ratio)||canvas.height!==Math.round(H*ratio)){
      canvas.width=Math.round(W*ratio);canvas.height=Math.round(H*ratio);
    }
    c.setTransform(ratio,0,0,ratio,0,0);
    if(focus){
      center=focus.center;
      scale=clamp(Math.min(width/1.55,height)/focus.extent,.15,420);
    }else if(fitNext){fit(plan);fitNext=false;}
    c.fillStyle='#12232a';c.fillRect(0,0,width,height);
    const step=grid();
    if(plan.sheet)overlay(plan.sheet,photo);
    for(const f of plan.floors){
      const chosen=f.id===id;
      shape(f.points,chosen?gold:'#506a71',chosen?2.5:1,chosen?'#eea6434d':'#83b1a721',true);
      if(chosen){
        for(const p of f.points)dot(p,gold,3.5);
        tag(f.points[0],Number(area(f.points).toFixed(2))+' m²',gold,0,21);
      }
    }
    c.lineCap='square';
    for(const w of plan.walls){
      const len=range(w.a,w.b),thick=Math.max(2.6,w.thickness*scale);
      let edge=0;
      const selected=w.id===id,stroke=selected?gold:paper;
      for(const o of w.openings){
        const left=o.center-o.width/2,right=o.center+o.width/2;
        line(local(w,edge),local(w,left),stroke,thick);edge=right;
        const door=o.kind==='door',color=o.id===id?gold:door?mint:blue;
        line(local(w,left),local(w,right),color,door?1.5:Math.max(3,thick*.55));
        if(door){
          const arc=[];
          for(let i=0;i<=24;i++)arc.push(local(w,left+Math.cos(i*Math.PI/48)*o.width,Math.sin(i*Math.PI/48)*o.width));
          arc.push(local(w,left));shape(arc,color,1.24);
        }
        if(o.id===id){
          if(focus){
            line(local(w,left),local(w,right),gold,4);
            for(const x of [left,right])dot(local(w,x),gold,7);
          }
          if(!focus)tag(local(w,o.center),metres(o.width),gold,0,-17);
        }
      }
      line(local(w,edge),w.b,stroke,thick);
      if(selected){
        const angle=bearing(w.a,w.b);
        tag(local(w,len/2),metres(len),gold,Math.abs(angle)>90?angle+180:angle,-17);
        dot(w.a,gold,6);dot(w.b,gold,4);
      }
    }
    c.lineCap='butt';
    for(const p of plan.props){
      c.save();c.translate(...screen(p.at));c.rotate(-p.angle*degree);
      const white=p.id===id?gold:mint;
      const w=Math.max(4,scale*p.width),d=Math.max(4,scale*p.depth);
      c.fillStyle=p.id===id?'#895b28':'#20584f';c.fillRect(-w/2,-d/2,w,d);
      c.strokeStyle=white;c.lineWidth=p.id===id?2.5:1;c.strokeRect(-w/2,-d/2,w,d);
      c.fillStyle=white;c.fillRect(-w*.24,d/2-3,w*.48,3);
      c.restore();
      if(id===p.id||w>84&&d>38)tag(p.at,furniture[p.kind][0],white);
    }
    if(!focus){
      c.setLineDash([5,6]);shape(plan.stops.map(loc),'#90f6ce',1.7);c.setLineDash([]);
      plan.stops.forEach((m,i)=>camera(m,false,String(i+1)));
      camera(frame||plan.start,true,frame?'':'Start');
    }
    if(dots.length){
      const draft=[...dots,...(hover?[hover]:[])];
      const box=tool==='room'&&hover;
      const [a,b]=draft;
      if(box)shape([a,[b[0],a[1]],b,[a[0],b[1]]],gold,2,'#ffc15718',true);
      else shape(draft,gold,1.8);
      for(const d of dots)dot(d,gold,4);
      if(hover)tag(hover,box?metres(Math.abs(a[0]-b[0]))+' × '+metres(Math.abs(a[1]-b[1])):
        metres(range(dots.at(-1),hover)),gold,0,-18);
    }
    if(hover&&tool!=='select')dot(hover,gold,3.4);
    compass(step);
  }
  return {draw,world,fit(){fitNext=true;},get scale(){return scale;},
    pan(x,y){center=[center[0]-x/scale,center[1]+y/scale];},
    zoom(k,x=width/2,y=height/2){
      const a=world(x,y);
      scale=clamp(scale*k,.15,320);
      const b=world(x,y);center=[center[0]+a[0]-b[0],center[1]+a[1]-b[1]];
    }};
}
