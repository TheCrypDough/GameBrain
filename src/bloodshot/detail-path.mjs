// Undo belongs to one editing session. Original matches stay immutable.
// A missing position is intentional until the creator places or joins pins.
export function correctPath(original,editsFromSave){
  let points=editsFromSave?editsFromSave.map((p,i)=>p===false?original[i]:p?{x:p[0],y:p[1],source:p[2]}:null):original.slice();
  const edits=[];
  function change(index,updates){
    edits.push({index,points});
    if(edits.length>64)edits.shift();
    const copy=points.slice();
    for(const [i,value] of updates)copy[i]=value;
    points=copy;
  }
  function pair(index){
    let start=-1,end=-1;
    for(const [i,p] of points.entries()){
      if(p?.source!=='pin')continue;
      if(i<index)start=i;
      else if(i>index){end=i;break;}
    }
    const left=points[index]?.source==='pin'?index:start;
    if(left>=0&&end>left+1)return [left,end];
    if(points[index]?.source==='pin'&&start>=0&&index>start+1)return [start,index];
  }
  return {
    points:()=>points,
    pin:(i,x,y)=>change(i,[[i,{x,y,source:'pin'}]]),
    clear:i=>change(i,[[i,null]]),
    reset:i=>change(i,[[i,original[i]]]),
    canUndo:()=>edits.length>0,pair,
    undo(){
      const prior=edits.pop();
      if(!prior)return;
      points=prior.points;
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

export function adjustTrack(get,track,source,changed){
  const {width,height,first,mark,fps,frames}=track;
  const scene=get('video'),overlay=get('overlay'),transport=get('frame');
  const controls=['prev','next','gap','hide','restore','fill','undo','x','y'];
  const path=correctPath(track.points,track.path),last=frames-1;
  let frame=mark-first,playing=false,timer,run=0;
  const controller=new AbortController();
  function on(target,event,fn){target.addEventListener(event,fn,{signal:controller.signal});}
  overlay.width=width;
  overlay.height=height;
  transport.max=String(last);
  get('x').max=String(width-1);
  get('y').max=String(height-1);
  function draw(){
    const points=path.points(),p=points[frame];
    plot(overlay.getContext('2d'),points,frame);
    const state=!p?'Gap':p.fixed?'Held here':p.source==='pin'?'Pinned':p.source==='bridge'?'Between pins':'Match '+Math.round(p.confidence*100)+'%';
    const caption='f'+(first+frame)+' · '+state;
    get('here').textContent=caption;
    transport.value=String(frame);
    transport.setAttribute('aria-valuetext',caption);
    if(playing)return;
    get('x').value=String(Math.round(p?.x??width/2));
    get('y').value=String(Math.round(p?.y??height/2));
    const ends=path.pair(frame);
    const gaps=points.filter(p=>!p).length;
    const pins=points.filter(p=>p?.source==='pin').length;
    get('count').textContent='Frames '+first+'–'+(first+last)+' · '+fps+' fps · '+(frames-gaps)+' of '+frames+' positions · '+pins+' pinned';
    const disabled={prev:frame===0,next:frame===last,gap:!gaps,hide:!p,fill:!ends,undo:!path.canUndo(),restore:p===track.points[frame]};
    for(const key of controls)get(key).disabled=!!disabled[key];
    get('between').textContent=ends?'Join replaces positions between f'+(first+ends[0])+' and f'+(first+ends[1])+'. You can undo this.':
      'Pin each end of a gap, then choose either end or a frame between those pins.';
    for(const key of ['try','export','keep'])get(key).disabled=gaps===frames;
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
    frame=Math.min(last,Math.floor(scene.currentTime*fps+.00001));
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
  on(scene,'loadeddata',()=>{get('play').disabled=false;});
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
    const next=points.findIndex((p,i)=>i>frame&&!p);
    select(next>=0?next:points.findIndex(p=>!p));
  });
  on(overlay,'click',event=>{
    if(playing){stop();return;}
    if(!scene.seeking)change(()=>path.pin(frame,...position(overlay,event,width,height)));
  });
  for(const key of ['x','y'])on(get(key),'input',()=>change(()=>path.pin(frame,Number(get('x').value),Number(get('y').value))));
  on(get('hide'),'click',()=>change(()=>path.clear(frame)));
  on(get('restore'),'click',()=>change(()=>path.reset(frame)));
  on(get('fill'),'click',()=>change(()=>path.bridge(frame)));
  on(get('undo'),'click',()=>change(()=>select(path.undo()??frame)));
  get('play').disabled=true;
  scene.src=source;
  draw();
  return {points:path.points,stop,dispose(){
    stop();
    controller.abort();
    scene.removeAttribute('src');
    scene.load();
    overlay.width=0;
  }};
}
