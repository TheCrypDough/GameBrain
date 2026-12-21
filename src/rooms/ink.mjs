import {edge,pointLimit,strokeLimit} from './mark.mjs';

const bound=x=>Math.round(Math.max(0,Math.min(edge,x)));
export function drawInk(ctx,strokes,marker){
  const {width:w,height:h}=ctx.canvas;
  ctx.save();
  ctx.lineJoin='round';ctx.lineCap='round';
  function path(line,cursor=false){
    ctx.beginPath();
    const x=line[0][0]*w/edge,y=line[0][1]*h/edge;
    if(line.length===1){
      ctx.arc(x,y,w*.024,0,Math.PI*2);
      if(cursor){
        ctx.moveTo(x-w*.012,y);ctx.lineTo(x+w*.012,y);
        ctx.moveTo(x,y-w*.012);ctx.lineTo(x,y+w*.012);
      }
    }else{
      ctx.moveTo(x,y);
      for(const [a,b] of line.slice(1))ctx.lineTo(a*w/edge,b*h/edge);
    }
    ctx.lineWidth=w*.008;ctx.strokeStyle='rgba(28,11,19,.82)';ctx.stroke();
    ctx.lineWidth=w*.0043;ctx.strokeStyle=cursor?'#ffffff':'#ff7580';ctx.stroke();
  }
  for(const line of strokes)path(line);
  if(marker)path([marker],true);
  ctx.restore();
}

const arrows={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};

export function pen(canvas,changed){
  let pointer=null,cursor=null,lines=[],active=false;
  function update(text=''){changed(lines,pointer!==null,text);}
  function limit(){
    const full=lines.length>=strokeLimit||lines.flat().length>=pointLimit;
    if(full)update('This drawing is full. Undo a stroke or save it.');
    return full;
  }
  function xy(e){
    const {left,top,width,height}=canvas.getBoundingClientRect();
    return [bound((e.clientX-left)*edge/width),bound((e.clientY-top)*edge/height)];
  }
  function stop(){
    const id=pointer;
    pointer=null;
    if(id!==null&&canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!active||e.button!==0||!e.isPrimary||pointer!==null||limit())return;
    e.preventDefault();
    pointer=e.pointerId;
    canvas.setPointerCapture(pointer);
    cursor=null;lines.push([xy(e)]);update();
  });
  function move(e){
    if(e.pointerId!==pointer)return;
    const a=lines.at(-1),[u,v]=a.at(-1),[x,y]=xy(e);
    if(Math.hypot(x-u,y-v)<30)return;
    if(lines.reduce((sum,line)=>sum+line.length,0)>=pointLimit){
      stop();update('This drawing is full. Undo a stroke or save it.');return;
    }
    a.push([x,y]);update();
  }
  canvas.addEventListener('pointermove',move);
  canvas.addEventListener('pointerup',e=>{
    if(e.pointerId!==pointer)return;
    move(e);
    if(pointer!==null){stop();update();}
  });
  for(const name of ['pointercancel','lostpointercapture'])canvas.addEventListener(name,e=>{
    if(e.pointerId!==pointer)return;
    stop();lines.pop();update('That stroke was interrupted. Try again.');
  });
  canvas.addEventListener('keydown',e=>{
    if(!active||pointer!==null)return;
    const delta=arrows[e.key],step=e.shiftKey?800:125;
    if(!delta&&!['Enter',' '].includes(e.key))return;
    e.preventDefault();
    cursor??=[edge/2,edge/2];
    if(delta)cursor=cursor.map((v,i)=>bound(v+delta[i]*step));
    else{
      if(e.repeat||limit())return;
      lines.push([cursor.slice()]);
    }
    update();
  });
  canvas.addEventListener('blur',()=>{if(cursor){cursor=null;update();}});
  return {
    get lines(){return lines;},
    get cursor(){return cursor;},
    get busy(){return pointer!==null;},
    edit(on,reset=false){
      active=on;stop();cursor=null;
      if(reset)lines=[];
      if(active){
        canvas.tabIndex=0;
        canvas.setAttribute('aria-describedby','rm-draw-help');
        canvas.setAttribute('aria-label','Mark this view. Use arrows to move and Space to circle a detail.');
      }else{
        canvas.removeAttribute('tabindex');canvas.removeAttribute('aria-describedby');
        canvas.setAttribute('aria-label','Width comparison');
      }
    },
    undo(){if(active&&pointer===null){lines.pop();update();}}
  };
}
