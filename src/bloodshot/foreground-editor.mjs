import {cornerLimit,keyLimit,foregroundAt,validForeground} from './foreground.mjs';

const clamp=(v,max,min=0)=>Math.max(min,Math.min(max,v));
const distance=([x,y],[a,b])=>Math.hypot(x-a,y-b);
const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};

function move(points,corner,dx,dy,{width,height}){
  if(corner<0){
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    dx=clamp(dx,width-Math.max(...xs),-Math.min(...xs));
    dy=clamp(dy,height-Math.max(...ys),-Math.min(...ys));
  }
  return points.map(([x,y],i)=>i===corner||corner<0?[clamp(x+dx,width),clamp(y+dy,height)]:[x,y]);
}

function projection(canvas){
  // object-fit:contain can put bars on either side of a tall picture.
  const {width,height}=canvas,rect=canvas.getBoundingClientRect();
  const scale=Math.min(rect.width/width,rect.height/height);
  return {scale,x:rect.left+(rect.width-width*scale)/2,y:rect.top+(rect.height-height*scale)/2};
}

function outline(points,closed){
  const path=new Path2D();
  points.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));
  if(closed)path.closePath();
  return path;
}

export function foregroundEditor(get,{paint,seek,quiet,clear}){
  const panel=get('cover'),picture=get('picture'),sketch=get('sketch');
  const note=get('cover-note'),jump=get('jump'),video=get('video');
  const print=get('preset').closest('.su-print');
  let keys=[],history=[],draft,cursor,drag,track,frame=0,corner=-1;
  const active=()=>track&&!video.seeking&&video.readyState>=2&&video.paused;
  const editing=()=>!!draft||panel.open;
  const guide=()=>foregroundAt(keys,frame,true)?.map(p=>p.map(Math.round));
  const stamp=n=>'f'+(track.first+n);

  function inputs(){
    const tracing=!!draft||panel.open&&keys.length>0;
    picture.classList.toggle('su-trace',tracing);
    picture.tabIndex=tracing?0:-1;
    picture.setAttribute('role',tracing?'application':'img');
    sketch.hidden=!draft;
    get('playback').hidden=panel.hidden=!!draft;
    print.inert=get('again').inert=!!draft;
    get('first').hidden=!!keys.length;
    get('change-cover').hidden=!keys.length;
    get('undo').hidden=!history.length;
    get('count').textContent=keys.length?keys.length+(keys.length===1?' key':' keys'):'';
    jump.replaceChildren(new Option('Go to key',''));
    for(const {at} of keys)jump.add(new Option(stamp(at),String(at)));
    jump.options[0].disabled=true;
  }
  function hint(){
    for(const k of ['draw','all','nudge','clear'])get(k).disabled=!active();
    if(draft){
      get('finish').disabled=draft.length<3;
      get('remove-point').disabled=!draft.length;
      get('count-points').textContent=draft.length+' of '+cornerLimit+' corners · Tap at least three points around the edge. Use arrows and Enter with a keyboard.';
    }
    if(!keys.length){
      get('cover-state').textContent='';
      return;
    }
    const here=keys.some(k=>k.at===frame);
    get('drop').disabled=!here||!active();
    get('pin-cover').disabled=!active()||here||keys.length===keyLimit;
    jump.value=here?String(frame):'';
    const range=stamp(keys[0].at)+(keys.length===1?'':'–'+stamp(keys.at(-1).at));
    const where=here?'Key here.':foregroundAt(keys,frame)?'Between keys.':'Dashed guide only. Set a key to extend the range.';
    get('cover-state').textContent='Protected at '+range+' · '+where+
      (keys.length===keyLimit?' All 16 keys used. Remove a key before adding one.':'');
  }
  function focus(){
    picture.focus({preventScroll:true});
    picture.scrollIntoView({block:'center',inline:'nearest'});
  }
  function refresh(message=''){
    note.textContent=message;
    inputs();
    paint();
  }
  function reset(data,saved=[]){
    keys=saved;track=data;history=[];drag=draft=cursor=null;corner=-1;
    panel.open=false;
    note.textContent='';
    inputs();
  }
  function change(next){
    if(next.length>keyLimit){refresh('Use up to 16 keys. Remove one before adding another.');return false;}
    if(next.length&&!validForeground(next,{...track.mesh,frames:track.frames})){
      const warning='Keep corners apart and avoid crossing edges, including between keys.';
      refresh(warning);
      if(draft)get('count-points').textContent=warning;
      return false;
    }
    if(history.length===20)history.shift();
    history.push(keys);
    keys=next;
    clear();
    if(!keys.length)corner=-1;
    draft=null;
    refresh();
    return true;
  }
  function set(points){
    const next=keys.filter(k=>k.at!==frame);
    next.push({at:frame,points});
    return change(next.sort((a,b)=>a.at-b.at));
  }
  function add(point){
    if(draft.length===cornerLimit){get('count-points').textContent='Finish with up to 24 corners. Undo a point to change it.';return;}
    cursor=point;
    draft.push(point);
    paint();
  }
  function cancel(){
    draft=drag=null;
    refresh();
    get('draw').focus();
  }
  function select(which){
    corner=which;
    note.textContent=(which<0?'Moving the entire outline.':'Moving corner '+(which+1)+'.')+
      ' Use the arrows. Hold Shift for larger steps. Press Enter to switch corners.';
    focus();
    paint();
  }
  function capture(event,within=false){
    const {x,y,scale}=projection(picture);
    if(!scale)return;
    const a=(event.clientX-x)/scale,b=(event.clientY-y)/scale;
    if(within&&(a<0||b<0||a>picture.width||b>picture.height))return;
    return [clamp(Math.round(a),picture.width),clamp(Math.round(b),picture.height)];
  }
  panel.ontoggle=()=>{
    if(!track)return;
    if(panel.open)quiet();
    drag=null;
    refresh();
  };
  get('draw').onclick=()=>{
    if(!active())return;
    draft=[];
    cursor=[Math.round(picture.width/2),Math.round(picture.height/2)];
    refresh();focus();
  };
  get('cancel-draw').onclick=cancel;
  get('remove-point').onclick=()=>{draft.pop();paint();};
  get('finish').onclick=()=>{
    if(draft?.length>=3&&set(draft))get('time').focus();
  };
  get('all').onclick=()=>{
    const {width:w,height:h}=picture;
    if(active()&&set([[0,0],[w,0],[w,h],[0,h]]))get('time').focus();
  };
  get('drop').onclick=()=>{if(active())change(keys.filter(k=>k.at!==frame));};
  get('pin-cover').onclick=()=>{if(active())set(guide());};
  get('clear').onclick=()=>{if(active()&&change([]))get('undo').focus();};
  get('undo').onclick=()=>{
    if(!history.length)return;
    quiet();keys=history.pop();corner=-1;drag=null;
    clear();refresh('Change undone.');
  };
  get('nudge').onclick=()=>{if(active())select(-1);};
  jump.onchange=()=>{if(jump.value)seek(+jump.value);};

  picture.onpointerdown=event=>{
    if(!editing()||!active()||event.button!==0||!event.isPrimary||drag)return;
    const point=capture(event,true);
    if(!point)return;
    if(draft){add(point);return;}
    if(!keys.length)return;
    const points=guide();
    const distances=points.map(p=>distance(point,p));
    const best=Math.min(...distances);
    corner=best*projection(picture).scale<=14?distances.indexOf(best):-1;
    if(corner<0&&!picture.getContext('2d').isPointInPath(outline(points,true),...point))return;
    picture.setPointerCapture(event.pointerId);
    drag={id:event.pointerId,point,points,frame};
    note.textContent='';
    paint();
  };
  function adjust(event){
    if(!drag||event.pointerId!==drag.id)return;
    const p=capture(event);
    if(!p||drag.frame!==frame||!active()){drag=null;paint();return;}
    const dx=p[0]-drag.point[0],dy=p[1]-drag.point[1];
    drag.preview=dx||dy?move(drag.points,corner,dx,dy,picture):null;
    paint();
  }
  picture.onpointermove=adjust;
  picture.onpointerup=event=>{
    if(!drag||event.pointerId!==drag.id)return;
    adjust(event);
    const result=drag?.preview;
    drag=null;
    if(result)set(result);else paint();
  };
  picture.onlostpointercapture=picture.onpointercancel=()=>{if(drag){drag=null;paint();}};
  picture.onkeydown=event=>{
    if(!editing()||!active()||event.altKey||event.ctrlKey||event.metaKey)return;
    const {key,shiftKey}=event;
    const delta=Object.hasOwn(arrows,key)?arrows[key]:null;
    if(!delta&&!['Escape','Enter','Backspace'].includes(key))return;
    event.preventDefault();
    if(draft){
      if(key==='Escape'){cancel();return;}
      if(key==='Backspace'){draft.pop();paint();return;}
      if(key==='Enter'){add(cursor);return;}
    }else{
      if(!keys.length)return;
      if(key==='Enter'){select(corner===keys[0].points.length-1?-1:corner+1);return;}
      if(!delta)return;
    }
    const [dx,dy]=delta.map(n=>n*(shiftKey?10:1));
    if(draft){cursor=move([cursor],0,dx,dy,picture)[0];paint();}
    else set(move(guide(),corner,dx,dy,picture));
  };

  function cover(index){
    if(frame!==index)drag=null;
    frame=index;
    return drag?.preview??foregroundAt(keys,index);
  }
  function annotate(ctx,strip,bar){
    if(keys.length){
      strip.fillStyle='#ffd985';
      for(const {at} of keys)strip.fillRect(at*bar,0,Math.max(3,bar),6);
    }
    if(!editing())return;
    hint();
    if(!video.paused)return;
    const {scale}=projection(picture);
    if(!scale)return;
    const shape=draft??drag?.preview??foregroundAt(keys,frame,true)??[];
    if(!shape.length&&!draft)return;
    const line=outline(shape,!draft);
    ctx.save();
    ctx.lineJoin='round';
    if(!draft&&!drag?.preview&&!foregroundAt(keys,frame))ctx.setLineDash([6/scale,5/scale]);
    ctx.lineWidth=3/scale;ctx.strokeStyle='#132322';ctx.stroke(line);
    ctx.lineWidth=1.4/scale;ctx.strokeStyle='#ffdb8f';ctx.stroke(line);
    ctx.setLineDash([]);
    shape.forEach(([x,y],i)=>{
      ctx.beginPath();ctx.arc(x,y,(i===corner?5:3.5)/scale,0,2*Math.PI);
      ctx.fillStyle=i===corner?'#91ffda':'#ffdb8f';ctx.fill();
      ctx.strokeStyle='#182520';ctx.stroke();
    });
    if(draft){
      ctx.strokeStyle='#a8ffe4';
      ctx.beginPath();ctx.arc(...cursor,7/scale,0,Math.PI*2);ctx.stroke();
      picture.setAttribute('aria-label','Add a corner at '+cursor.join(', ')+' with Enter. Move with arrows. Escape cancels.');
    }else picture.setAttribute('aria-label','Foreground '+(corner<0?'outline':'corner '+(corner+1))+' at '+stamp(frame)+'. Arrows move. Enter selects a corner.');
    ctx.restore();
  }

  return {reset,cover,annotate,keys:()=>keys};
}
