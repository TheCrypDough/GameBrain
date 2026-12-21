import { line,project } from './frame.mjs';
import { gold,teal,ink,orange,violet,path,target } from './plot.mjs';

const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));

export function pane(root,record,urls,{select,place,clear,active}){
  const {report}=record;
  const el=key=>root.querySelector('[data-'+key+']');
  const canvas=el('image'),ctx=canvas.getContext('2d'),camera=el('camera');
  let image,pending,message='',index,zoom=1,x=.5,y=.5,drag,last;
  const screen=(u,v)=>[(.5+(u-x)*zoom)*canvas.clientWidth,(.5+(v-y)*zoom)*canvas.clientHeight];
  const local=e=>{
    const box=canvas.getBoundingClientRect();
    return {index,u:clamp(x+((e.clientX-box.left)/box.width-.5)/zoom),
      v:clamp(y+((e.clientY-box.top)/box.height-.5)/zoom)};
  };
  const center=(u,v)=>{
    const half=.5/zoom;
    x=clamp(u,half,1-half);y=clamp(v,half,1-half);
  };
  function draw(state=last){
    last=state;
    const {clientWidth:w,clientHeight:h}=canvas;
    if(!state||!w||!h)return;
    const {pair,pairs,predictions,edges,end,step,boxes=[],outline=[],pending=[]}=state;
    const ratio=Math.min(2,window.devicePixelRatio||1);
    const width=Math.round(w*ratio),height=Math.round(width*report.height/report.width);
    if(canvas.width!==width||canvas.height!==height){
      canvas.width=width;canvas.height=height;
    }
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    ctx.fillStyle=ink;ctx.fillRect(0,0,w,h);
    const here=pair?.find(m=>m?.index===index);
    el('clear').disabled=!here;
    el('zoom').disabled=!image;
    el('zoom').textContent=zoom+'×';
    canvas.classList.toggle('sv-magnified',zoom>1);
    const fixed=here?Math.round(here.u*report.width)+', '+Math.round(here.v*report.height)+' px':'';
    el('tip').textContent=message||fixed||(step===4?'Furniture · '+pending.length+' of 3 points':step===-1?'Camera position · Photo '+(index+1):step===3?'Tap where the wall meets the ground.':
      predictions[step]?'Hollow ring · predicted position':'Tap the same detail in both views.');
    if(!image)return;
    const [sx,sy]=screen(0,0);
    ctx.drawImage(image,sx,sy,w*zoom,h*zoom);
    const other=pair?.find(m=>m&&m.index!==index);
    if(other)path(ctx,line(report,other,index).map(p=>screen(...p)),gold,1.5,[8,5]);
    function guide(edge,color,width){
      const xy=edge.map(p=>project(report,p,index));
      if(xy.every(p=>p&&Math.max(Math.abs(p.u),Math.abs(p.v))<25))
        path(ctx,xy.map(p=>screen(p.u,p.v)),color,width);
    }
    for(const edge of edges)guide(edge,orange,3);
    for(const edge of boxes)guide(edge,violet,1.5);
    for(const edge of outline)guide(edge,gold,2.25);
    for(const [i,m] of pending.entries())if(m.index===index)
      target(ctx,screen(m.u,m.v),String(i+1),gold,8);
    for(const i of pairs.map((_,i)=>i).sort((a,b)=>Number(a===step)-Number(b===step))){
      const p=pairs[i].find(m=>m?.index===index);
      const point=p||(predictions[i]&&project(report,predictions[i],index));
      if(!point||point.u<0||point.u>1||point.v<0||point.v>1)continue;
      target(ctx,screen(point.u,point.v),'ABC'[i],i===step?gold:teal,i===step?11:7,!p);
    }
    if(end?.index===index)target(ctx,screen(end.u,end.v),'',orange,9);
  }
  function show(i){
    if(index===i)return;
    camera.value=String(i);index=i;drag=null;
    image=null;zoom=1;center(.5,.5);
    if(pending){pending.onload=pending.onerror=null;pending.removeAttribute('src');}
    message=urls[i]?'Loading…':'Pin this photo in the Library to see it.';
    draw();
    if(!urls[i])return;
    pending=new Image();
    pending.onload=()=>{image=pending;message='';draw();};
    pending.onerror=()=>{message='Could not open this view. Check its Library version.';draw();};
    pending.src=urls[i];
  }
  camera.onchange=()=>{select(Number(camera.value));camera.value=String(index);};
  el('clear').onclick=()=>clear(index);
  el('zoom').onclick=()=>{
    const m=active(index);
    zoom=zoom===1?3:zoom===3?8:1;
    center(m?.u??x,m?.v??y);draw();
  };
  canvas.onpointerdown=e=>{
    if(!image||drag||e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    canvas.focus({preventScroll:true});
    drag={id:e.pointerId,u:e.clientX,v:e.clientY,x,y,moved:false};
  };
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const dx=drag.u-e.clientX,dy=drag.v-e.clientY;
    if(!drag.moved&&Math.hypot(dx,dy)<5)return;
    drag.moved=true;
    if(zoom>1){center(drag.x+dx/canvas.clientWidth/zoom,drag.y+dy/canvas.clientHeight/zoom);draw();}
  };
  canvas.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    const click=!drag.moved;
    drag=null;
    if(click)place(local(e));
  };
  canvas.onlostpointercapture=canvas.onpointercancel=e=>{if(drag?.id===e.pointerId)drag=null;};
  canvas.onkeydown=e=>{
    if(!image||e.ctrlKey||e.altKey||e.metaKey)return;
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1],Enter:[0,0]}[e.key];
    if(!delta)return;
    e.preventDefault();
    const m=active(index);
    if(!m&&e.key!=='Enter')return;
    const k=e.shiftKey?5:1;
    const u=clamp((m?.u??x)+k*delta[0]/report.width),v=clamp((m?.v??y)+k*delta[1]/report.height);
    if(zoom>1)center(u,v);
    place({index,u,v},e.key!=='Enter');
  };
  new ResizeObserver(()=>draw()).observe(canvas);
  return {show,draw};
}
