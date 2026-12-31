import {clearSpot,imagePoint,validZone} from './lettering-zone.mjs';
import {layoutLine,checkCards} from './lettering.mjs';
import {positions} from './lettering-study.mjs';
import {timing} from './lettering-motion.mjs';

function bounds([a,b],[x,y]){
  return [Math.min(a,x),Math.min(b,y),Math.max(a,x),Math.max(b,y)];
}
function outline(ctx,rect,stroke){
  const [l,t,r,b]=rect;
  ctx.save();
  for(const [color,n] of [['#0b1111',stroke*2],['#ffcc78',stroke]]){
    ctx.strokeStyle=color;
    ctx.lineWidth=n;
    ctx.strokeRect(l,t,r-l,b-t);
  }
  ctx.restore();
}

export function protectDetail(get,{current,commit,pause,seek,paint}){
  const box=get('protect'),mark=get('mark'),screen=get('picture'),note=get('protected');
  const stop=get('stop-mark'),clear=get('unmark'),move=get('avoid');
  const guide=get('drawing'),text=get('corners');
  let point,anchor,grab;
  function refresh(){
    const row=current()?.row;
    if(!row)return;
    mark.disabled=false;
    clear.hidden=!row.zone;
    mark.textContent=row.zone?'Redraw box':'Mark area';
    move.hidden=true;
    note.textContent='';
    if(!row.zone)return;
    try{
      const {scene:{width,height,fps,frames},ctx}=current();
      checkCards([row],frames);
      const at=place=>layoutLine(ctx,{...row,place},width,height,fps);
      const choice=clearSpot(row.place,row.place,at,row.zone);
      if(choice===row.place)note.textContent='The whole line clears this area, including the backing and movement.';
      else if(!choice)note.textContent='No position fits. Shorten the text or try a smaller style. Your current line covers the area.';
      else{
        note.textContent='The title crosses this area. Compare another position.';
        move.hidden=false;
        move.textContent='Move to '+positions[choice].toLowerCase();
        move.onclick=()=>{commit({...row,place:choice});mark.focus();};
      }
    }catch{note.textContent='Write a line that fits to check this area.';}
  }
  function release(){
    if(grab&&screen.hasPointerCapture(grab.id))screen.releasePointerCapture(grab.id);
    grab=null;
  }
  function end(){
    release();
    point=anchor=null;
    guide.hidden=true;
    screen.removeAttribute('tabindex');
    screen.removeAttribute('aria-describedby');
    screen.classList.remove('bt-mark');
    screen.setAttribute('aria-label','Lettering preview');
    get('edit').inert=false;
    get('keys').inert=get('step').inert=false;
  }
  function exit(){
    end();paint();mark.focus();
  }
  function choose(p){
    point=p;
    if(!anchor){anchor=p;paint();return;}
    const zone=bounds(anchor,p);
    if(!validZone(zone,screen.width,screen.height)){
      text.textContent='Choose the opposite corner. The box needs both height and width.';
      return;
    }
    const {row}=current();
    end();
    commit({...row,zone});
    mark.focus();
  }
  mark.onclick=()=>{
    const data=current();
    if(!data)return;
    if(get('bring')?.disabled){note.textContent='Wait for the saved captions to finish loading.';return;}
    const {row,scene}=data;
    pause();
    const frame=Number(get('frame').value);
    if(frame<row.first||frame>=row.until)seek(row.first+timing(row,scene.fps).enter);
    point=[Math.round(screen.width/2),Math.round(screen.height/2)];
    anchor=null;
    guide.hidden=false;
    screen.tabIndex=0;
    screen.classList.add('bt-mark');
    screen.setAttribute('aria-describedby',text.id);
    screen.focus();
    guide.scrollIntoView({block:'center'});
    get('edit').inert=true;
    get('keys').inert=get('step').inert=true;
    paint();
  };
  clear.onclick=()=>{
    const row={...current().row};
    delete row.zone;
    commit(row);mark.focus();
  };
  stop.onclick=exit;
  screen.onkeydown=e=>{
    if(!point)return;
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(Array.isArray(delta)){
      e.preventDefault();
      const step=e.shiftKey?1:Math.max(1,Math.round(Math.min(screen.width,screen.height)/24));
      point=point.map((v,i)=>Math.min(i?screen.height:screen.width,Math.max(0,v+step*delta[i])));
      paint();
    }else if(e.key==='Enter'||e.key===' '){
      e.preventDefault();if(!e.repeat)choose(point);
    }
  };
  function pixel(e,outside=false){
    return imagePoint(screen.getBoundingClientRect(),screen.width,screen.height,e.clientX,e.clientY,outside);
  }
  screen.onpointerdown=e=>{
    if(!point||grab||e.button!==0)return;
    const p=pixel(e);
    if(!p)return;
    screen.setPointerCapture(e.pointerId);
    grab={id:e.pointerId,from:p,x:e.clientX,y:e.clientY};
    point=p;paint();
  };
  screen.onpointermove=e=>{
    if(!point||grab&&grab.id!==e.pointerId)return;
    const p=pixel(e,!!grab);
    if(p){point=p;paint();}
  };
  screen.onpointerup=e=>{
    if(!grab||grab.id!==e.pointerId)return;
    const p=pixel(e,true);
    if(!anchor&&Math.hypot(e.clientX-grab.x,e.clientY-grab.y)>5)anchor=grab.from;
    release();
    if(p)choose(p);
  };
  screen.onpointercancel=e=>{if(grab?.id===e.pointerId){release();paint();}};
  box.ontoggle=()=>{if(point&&!box.open)end();paint();};
  return {
    refresh,
    cancel(){
      if(!point)return false;
      exit();return true;
    },
    reset(){end();box.open=false;},
    draw(ctx){
      const data=current();
      if(!data)return false;
      const stroke=Math.max(1,Math.round(Math.min(screen.width,screen.height)/170));
      if(!point){
        if(box.open&&data.row.zone)outline(ctx,data.row.zone,stroke);
        return false;
      }
      const [x,y]=point;
      if(anchor||grab)outline(ctx,bounds(anchor??grab.from,point),stroke);
      const radius=stroke*6;
      outline(ctx,[x-radius,y-radius,x+radius,y+radius],stroke);
      ctx.fillStyle='#ffcc78';
      ctx.fillRect(x-stroke,y-stroke,2*stroke,2*stroke);
      text.textContent=(anchor?'Choose the opposite corner.':'Drag a box or choose the first corner.')+
        ' Arrows move. Shift for one pixel. Enter marks. '+x+', '+y+'.';
      screen.setAttribute('aria-label','Protect part of the clean picture');
      return true;
    }
  };
}
