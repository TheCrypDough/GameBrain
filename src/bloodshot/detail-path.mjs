import {pictureFrame} from './follow-window.mjs';
import {availability,within} from './detail-window.mjs';

// Undo belongs to one editing session. Original matches stay immutable.
// A missing position is intentional until the creator places or joins pins.
export function correctPath(original,editsFromSave,span){
  let points=editsFromSave?editsFromSave.map((p,i)=>p===false?original[i]:p?{x:p[0],y:p[1],source:p[2]}:null):original.slice();
  const edits=[];
  const all=[0,original.length-1];
  const bounds=()=>span??all;
  const active=i=>i>=bounds()[0]&&i<=bounds()[1];
  function change(index,updates,range=bounds()){
    edits.push({index,points,span});
    span=range[0]===0&&range[1]===all[1]?undefined:range;
    if(edits.length>64)edits.shift();
    const copy=points.slice();
    for(const [i,value] of updates)copy[i]=value;
    points=copy;
  }
  function pair(index){
    if(!active(index))return;
    let start=-1,end=-1;
    for(const [i,p] of points.entries()){
      if(!active(i)||p?.source!=='pin')continue;
      if(i<index)start=i;
      else if(i>index){end=i;break;}
    }
    const left=points[index]?.source==='pin'?index:start;
    if(left>=0&&end>left+1)return [left,end];
    if(points[index]?.source==='pin'&&start>=0&&index>start+1)return [start,index];
  }
  return {
    points:()=>within(points,span),
    positions:()=>points,span:()=>span,bounds,active,
    // A timing proposal can only hold an existing endpoint outside
    // the interval or trim the head. No gap is bridged implicitly.
    audition(index,range){
      if(!Array.isArray(range)||range.length!==2)return;
      const [c,d]=range,[a,b]=bounds();
      if(!Number.isInteger(c)||!Number.isInteger(d)||c<0||d>=points.length||c>b||d<b||
         (c===a&&d===b)||(c!==a&&d!==b)||!points[a]||!points[b]||(c>a&&!points[c]))return;
      const updates=[];
      for(let i=c;i<a;i++)updates.push([i,{x:points[a].x,y:points[a].y,source:i===c?'pin':'bridge'}]);
      for(let i=b+1;i<=d;i++)updates.push([i,{x:points[b].x,y:points[b].y,source:i===d?'pin':'bridge'}]);
      if(updates.some(([i])=>points[i]))return;
      change(index,updates,range);
      return true;
    },
    setRange(index,a,b){
      if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b>=points.length||b<a)return;
      if(a===bounds()[0]&&b===bounds()[1])return;
      change(index,[],[a,b]);
    },
    pin:(i,x,y)=>change(i,[[i,{x,y,source:'pin'}]]),
    clear:i=>change(i,[[i,null]]),
    reset:i=>change(i,[[i,original[i]]]),
    canUndo:()=>edits.length>0,pair,
    undo(){
      const prior=edits.pop();
      if(!prior)return;
      points=prior.points;
      span=prior.span;
      return prior.index;
    },
    bridge(i){
      const ends=pair(i);
      if(!ends)return;
      const [a,b]=ends,positions=[];
      const interpolate=(axis,k)=>Math.round(points[a][axis]+(points[b][axis]-points[a][axis])*(k-a)/(b-a));
      for(let k=a+1;k<b;k++)positions.push([k,{x:interpolate('x',k),y:interpolate('y',k),source:'bridge'}]);
      change(i,positions);
    }
  };
}

export function position(el,event,width,height){
  const box=el.getBoundingClientRect();
  const scale=(value,total)=>Math.max(0,Math.min(total-1,Math.floor(total*value)));
  return [scale((event.clientX-box.left)/box.width,width),scale((event.clientY-box.top)/box.height,height)];
}

function plot(ctx,points,index){
  const {width,height}=ctx.canvas;
  ctx.clearRect(0,0,width,height);
  const radius=Math.min(width,height)/32;
  ctx.lineWidth=radius/5;
  ctx.beginPath();
  let next=false;
  for(const p of points){
    if(p)ctx[next?'lineTo':'moveTo'](p.x,p.y);
    next=!!p;
  }
  ctx.strokeStyle='#1c2b29b3';ctx.stroke();
  ctx.strokeStyle='#a2fff2';ctx.lineWidth=radius/10;ctx.stroke();
  const point=points[index];
  if(!point)return;
  ctx.beginPath();ctx.arc(point.x,point.y,radius,0,2*Math.PI);
  ctx.strokeStyle='#1a160ed9';ctx.lineWidth=radius/2;ctx.stroke();
  ctx.strokeStyle=point.source?'#82e2ff':'#ffc266';ctx.lineWidth=radius/4;ctx.stroke();
}

function timing(canvas,points,frame,[from,to],keys){
  const {width,height}=canvas,ctx=canvas.getContext('2d');
  const step=width/points.length;
  ctx.fillStyle='#252b2b';
  ctx.fillRect(0,0,width,height);
  ctx.fillStyle=keys?'#294540':'#713e34';
  ctx.fillRect(Math.floor(step*from),0,Math.ceil(step*(to+1))-Math.floor(step*from),height);
  for(const [i,p] of points.entries()){
    if(!p)continue;
    ctx.fillStyle=p.source?'#82e2ff':'#eeb35e';
    ctx.fillRect(Math.floor(step*i),3,Math.ceil(step*(i+1))-Math.floor(step*i),height-6);
  }
  const at=Math.min(width-3,Math.max(3,Math.round((frame+.5)*step)));
  ctx.fillStyle='#111';
  ctx.fillRect(at-5,0,10,height);
  ctx.fillStyle='white';
  ctx.fillRect(at-2,0,4,height);
}

export function adjustTrack(get,track,source,changed,onDraw){
  const {width,height,first,mark,fps,frames}=track;
  const scene=get('video'),overlay=get('overlay'),transport=get('frame');
  const controls=['prev','next','gap','hide','restore','fill','undo','x','y'];
  if(!onDraw)controls.push('start','end','whole');
  const path=correctPath(track.points,track.path,track.span),last=frames-1;
  const [start,end]=path.bounds();
  let frame=Math.max(start,Math.min(end,mark-first)),playing=false,timer,run=0;
  const controller=new AbortController();
  function on(target,event,fn){target.addEventListener(event,fn,{signal:controller.signal});}
  overlay.width=width;
  overlay.height=height;
  transport.max=String(last);
  get('x').max=String(width-1);
  get('y').max=String(height-1);
  function draw(){
    const points=path.points(),p=points[frame];
    const brush=overlay.getContext('2d');
    plot(brush,points,frame);
    const camera=onDraw?.({scene,brush,points,frame,playing});
    const [a,b]=path.bounds(),outside=!path.active(frame);
    timing(get('map'),camera?.keys??points,frame,[a,b],camera?.keys);
    const state=camera?.keys?(p?.source==='pin'?'Camera pin':'No pin'):outside?'Outside the choice':!p?'Gap':p.fixed?'Held here':p.source==='pin'?'Pinned':p.source==='bridge'?'Between pins':'Match '+Math.round(p.confidence*100)+'%';
    const caption='f'+(first+frame)+' · '+state;
    get('here').textContent=caption;
    transport.value=String(frame);
    transport.setAttribute('aria-valuetext',caption);
    if(playing)return;
    get('x').value=String(Math.round(p?.x??width/2));
    get('y').value=String(Math.round(p?.y??height/2));
    const ends=path.pair(frame);
    const {count,longest,opportunities}=availability(points);
    const gaps=b-a+1-count;
    const pins=path.positions().filter(p=>p?.source==='pin').length;
    const secs=n=>(n/fps).toFixed(2)+' s';
    if(!onDraw)get('duration').textContent='f'+(first+a)+'–'+(first+b)+' · '+(!count?'No ring in this range. Add a point or widen the choice.':
      secs(count)+' available'+(opportunities>1?' · '+secs(longest)+' longest stretch':'')+
      (gaps?' · '+gaps+(gaps===1?' gap frame':' gap frames'):''));
    get('map').setAttribute('aria-label',camera?.keys?pins+' camera pins':onDraw?count+' of '+frames+' camera positions':'Choice timing. '+get('duration').textContent);
    get('count').textContent='Frames '+first+'–'+(first+last)+' · '+fps+' fps · '+
      (camera?.keys?pins+(pins===1?' camera pin':' camera pins'):count+' of '+frames+' positions · '+pins+' pinned');
    const disabled={prev:frame===0,next:frame===last,gap:!gaps,hide:!p,fill:!ends,undo:!path.canUndo(),restore:outside||p===track.points[frame],
      x:outside,y:outside,start:frame===a||frame>b,end:frame===b||frame<a,whole:!path.span()};
    for(const key of controls)get(key).disabled=!!disabled[key];
    get('between').textContent=ends?'Join replaces positions between f'+(first+ends[0])+' and f'+(first+ends[1])+'. You can undo this.':
      'Pin each end of a gap, then choose either end or a frame between those pins.';
    if(!onDraw)for(const key of ['try','export','keep'])get(key).disabled=count===0;
  }
  function stop(){
    run++;
    cancelAnimationFrame(timer);
    playing=false;
    scene.pause();
    get('play').textContent='Play track';
    draw();
  }
  function select(i){
    if(playing)stop();
    frame=Math.min(last,Math.max(0,i));
    if(scene.readyState>=1)scene.currentTime=frame/fps;
    draw();
  }
  function tick(){
    if(!playing)return;
    frame=Math.min(last,pictureFrame(scene.currentTime,fps));
    draw();
    timer=requestAnimationFrame(tick);
  }
  function change(action){
    if(playing)return;
    action();
    draw();
    changed();
  }
  on(scene,'loadedmetadata',()=>select(frame));
  on(scene,'loadeddata',()=>{get('play').disabled=false;if(onDraw)draw();});
  if(onDraw)on(scene,'seeked',draw);
  on(scene,'ended',()=>{stop();select(last);});
  on(scene,'pause',()=>{if(playing)stop()});
  on(scene,'error',()=>{stop();get('status').textContent='Could not play this movie here. Check the MP4 on your device.';});
  on(get('play'),'click',async()=>{
    if(playing){stop();return;}
    if(frame>=last)select(0);
    const turn=++run;
    playing=true;
    for(const key of controls)get(key).disabled=true;
    get('play').textContent='Pause';
    try{await scene.play();if(run===turn)tick();}
    catch{if(run===turn)stop();}
  });
  on(transport,'input',()=>select(Number(transport.value)));
  on(get('prev'),'click',()=>select(frame-1));
  on(get('next'),'click',()=>select(frame+1));
  on(get('gap'),'click',()=>{
    const points=path.points();
    const gap=(p,i)=>path.active(i)&&!p;
    const next=points.findIndex((p,i)=>i>frame&&gap(p,i));
    select(next>=0?next:points.findIndex(gap));
  });
  on(get('map'),'click',event=>select(position(get('map'),event,frames,1)[0]));
  if(!onDraw){
    on(get('start'),'click',()=>change(()=>path.setRange(frame,frame,path.bounds()[1])));
    on(get('end'),'click',()=>change(()=>path.setRange(frame,path.bounds()[0],frame)));
    on(get('whole'),'click',()=>change(()=>path.setRange(frame,0,last)));
  }
  on(overlay,'click',event=>{
    if(playing){stop();return;}
    if(path.active(frame)&&!scene.seeking)change(()=>path.pin(frame,...position(overlay,event,width,height)));
  });
  for(const key of ['x','y'])on(get(key),'input',()=>change(()=>path.pin(frame,Number(get('x').value),Number(get('y').value))));
  on(get('hide'),'click',()=>change(()=>path.clear(frame)));
  on(get('restore'),'click',()=>change(()=>path.reset(frame)));
  on(get('fill'),'click',()=>change(()=>path.bridge(frame)));
  on(get('undo'),'click',()=>change(()=>select(path.undo()??frame)));
  get('play').disabled=true;
  scene.src=source;
  draw();
  function pinHere(){
    const p=path.points()[frame];
    if(p?.source==='pin'){change(()=>path.reset(frame));return;}
    change(()=>path.pin(frame,Math.min(width-1,Math.round(p?.x??width/2)),Math.min(height-1,Math.round(p?.y??height/2))));
  }
  function edits(){
    // Keep the saved distinction between an absent observation and a
    // deliberate hide, even if a framing change never touched that frame.
    return path.positions().map((p,i)=>{
      if(!p)return track.path?.[i]===false&&!track.points[i]?false:null;
      return p.source?[p.x,p.y,p.source]:false;
    });
  }
  function useTiming(range){
    if(JSON.stringify([path.span(),edits()])!==JSON.stringify([track.span,track.path]))return false;
    stop();
    const [a,b]=path.bounds();
    if(!path.audition(frame,range))return false;
    select(a===range[0]?b+1:range[0]);
    changed();
    return true;
  }
  return {points:path.points,edits,useTiming,span:path.span,stop,draw,select,pinHere,dispose(){
    stop();
    controller.abort();
    scene.removeAttribute('src');
    scene.load();
    overlay.width=0;
  }};
}
