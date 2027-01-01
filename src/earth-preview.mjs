import {byteLimit,readTracking,localPoint,localSight,sighting,bestFrame} from './earth-tracking.mjs';

const root=document.querySelector('[data-earth-preview]');
const el=name=>root.querySelector('[data-earth-'+name+']');
const file=el('file'),monitor=el('monitor'),status=el('status'),frame=el('frame'),point=el('point');
const map=el('map'),view=el('view');
const units=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const meters=x=>units.format(Math.abs(x)<.05?0:x)+' m';
let current,shot,drawRoute,serial=0;

function circle(ctx,x,y,r,color){
  ctx.fillStyle=color;
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
}
function line(ctx,a,b,color,width){
  ctx.strokeStyle=color;ctx.lineWidth=width;
  ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
}

function survey(data){
  const ctx=map.getContext('2d');
  const {width:w,height:h}=map;
  const place=r=>localPoint(data,r.position);
  const route=data.frames.slice(0,data.numFrames).map(place),marks=data.markers.map(place);
  let west=Infinity,east=-Infinity,north=-Infinity,south=Infinity;
  for(const [x,y] of [...route,...marks]){
    west=Math.min(west,x);east=Math.max(east,x);north=Math.max(north,y);south=Math.min(south,y);
  }
  const scale=Math.min((w-108)/Math.max(east-west,10),(h-108)/Math.max(north-south,10));
  const paper=([x,y])=>[w/2+(x-(east+west)/2)*scale,h/2-(y-(south+north)/2)*scale];
  const path=new Path2D();
  for(const pos of route)path.lineTo(...paper(pos));
  const tick=10**Math.ceil(Math.log10(32/scale));
  return (i,landmark)=>{
    const pose=data.frames[i];
    ctx.fillStyle='#102326';ctx.fillRect(0,0,w,h);
    const step=tick*scale,origin=paper([0,0]);
    for(let x=origin[0]%step;x<w;x+=step)line(ctx,[x,0],[x,h],'#1d383b',1);
    for(let y=origin[1]%step;y<h;y+=step)line(ctx,[0,y],[w,y],'#1d383b',1);
    ctx.lineJoin='round';ctx.strokeStyle='#82ded6';ctx.lineWidth=4;ctx.stroke(path);
    for(const m of marks)circle(ctx,...paper(m),5,'#fff5d9');
    const [x,y]=paper(route[i]);
    if(landmark>=0){
      const to=paper(marks[landmark]);
      line(ctx,[x,y],to,'#dab677',2);
      circle(ctx,...to,13,'#ffcf76');circle(ctx,...to,6,'#132424');
    }
    const [dx,dy]=localSight(data,pose.rotation);
    if(Math.hypot(dx,dy)>.001){
      const bearing=Math.atan2(-dy,dx);
      const side=a=>[x+42*Math.cos(bearing+a),y+42*Math.sin(bearing+a)];
      ctx.fillStyle='#94e9e3';ctx.beginPath();ctx.moveTo(...side(0));
      ctx.lineTo(x-14*Math.sin(bearing),y+14*Math.cos(bearing));
      ctx.lineTo(x+14*Math.sin(bearing),y-14*Math.cos(bearing));ctx.fill();
    }
    circle(ctx,x,y,11,'#eafdf9');circle(ctx,x,y,6,'#0a5a57');
    ctx.fillStyle='#d3e3e1';ctx.font='bold 24px system-ui';
    ctx.fillText('N ↑',w-67,32);ctx.fillText(meters(tick)+' grid',18,h-17);
    return {position:route[i],marker:marks[landmark]};
  };
}

function finder(data,hit){
  const ctx=view.getContext('2d'),{width:w,height:h}=view;
  const scale=Math.min((w-18)/data.width,(h-18)/data.height);
  const fw=scale*data.width,fh=scale*data.height,l=(w-fw)/2,t=(h-fh)/2;
  ctx.fillStyle='#0c1719';ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#193133';ctx.fillRect(l,t,fw,fh);
  ctx.strokeStyle='#73908b';ctx.lineWidth=2;ctx.strokeRect(l,t,fw,fh);
  for(const k of [1/3,2/3]){
    line(ctx,[l+fw*k,t],[l+fw*k,t+fh],'#355151',1);
    line(ctx,[l,t+fh*k],[l+fw,t+fh*k],'#355151',1);
  }
  line(ctx,[w/2-10,h/2],[w/2+10,h/2],'#b5d3ca',2);
  line(ctx,[w/2,h/2-10],[w/2,h/2+10],'#b5d3ca',2);
  if(hit?.visible){
    const x=l+fw*hit.u,y=t+fh*hit.v;
    circle(ctx,x,y,12,'#ffcf76');circle(ctx,x,y,5,'#102326');
  }
}

function draw(){
  if(!current)return;
  const index=Number(frame.value)-1,i=point.selectedIndex;
  const pose=current.frames[index],mark=current.markers[i];
  const {position:[x,y,z],marker}=drawRoute(index,i);
  el('clock').textContent='Frame '+(index+1)+' of '+current.numFrames+' · '+(index/current.frameRate).toFixed(2)+' s';
  el('height').textContent='Camera · '+meters(x)+' E, '+meters(y)+' N, '+meters(z)+' up';
  el('detail').textContent='Vertical field of view · '+units.format(pose.fov)+'°';
  if(!mark)return;
  const hit=sighting(current,pose,mark);
  finder(current,hit);
  const distance=Math.hypot(x-marker[0],y-marker[1],z-marker[2]);
  el('distance').textContent=meters(distance)+' from camera · '+(hit?.visible?'In frame':hit?'Out of frame':'At or behind lens');
  el('best').disabled=shot.best<0||shot.best===index;
}

function select(){
  if(!current)return;
  const mark=current.markers[point.selectedIndex];
  if(mark){
    shot=bestFrame(current,mark);
    el('count').textContent=shot.count?shot.count+' of '+current.numFrames+' frames contain this point.':
      'This point never enters the frame. Try a different point or revise the shot.';
    el('best').textContent=shot.best<0?'No matching frame':'Best framing · '+(shot.best+1);
  }
  draw();
}

function show(data){
  current=data;
  const system={global:'Global · Earth-centered',translated:'Local · shifted global axes',enu:'Local · east, north, up'}[data.system];
  el('type').textContent=system;
  el('anchor').textContent='Origin · '+(data.landmark||'Below the first frame')+' · '+
    data.anchor.latitude.toFixed(6)+', '+data.anchor.longitude.toFixed(6);
  frame.max=data.numFrames;frame.value=1;
  point.replaceChildren(...data.markers.map((m,i)=>new Option(m.name,String(i))));
  el('target').hidden=!data.markers.length;
  drawRoute=survey(data);select();
  monitor.hidden=false;
  status.textContent=data.width+' × '+data.height+' · '+data.frameRate+' fps · '+data.markers.length+' track points'+
    (data.frames.length>data.numFrames?' · Extra end key kept for Blender':'');
}

file.onchange=async()=>{
  const ticket=++serial;
  current=shot=drawRoute=null;
  monitor.hidden=true;
  const selected=file.files[0];
  file.setCustomValidity('');
  status.textContent='';
  if(!selected)return;
  status.textContent='Checking the camera on this device…';
  try{
    if(selected.size>byteLimit)throw Error('Choose a tracking file up to 12 MiB.');
    if(!/\.json$/i.test(selected.name))throw Error('Choose a JSON file.');
    const data=await selected.arrayBuffer();
    if(ticket!==serial)return;
    show(readTracking(data));
  }catch(e){
    if(ticket!==serial)return;
    status.textContent=e.message;
    file.setCustomValidity(e.message);
  }
};
point.onchange=select;
frame.oninput=draw;
el('best').onclick=()=>{if(current&&shot?.best>=0){frame.value=shot.best+1;draw();}};
