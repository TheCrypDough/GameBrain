import {cameraTeam} from './camera-team.mjs';
import {screenPoint,matchingArgs,matchInput,cameraReading} from './camera-fit.mjs';

const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
const small=x=>+x.toFixed(5);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const emptyTip='Choose a photo of this set, or start with a practice angle.';
const duplicate='Choose a different detail. Each pair needs its own landmark.';

function painted(canvas,image,points,pending,cursor,editing,zoom){
  const {width,height}=image;
  canvas.width=width;canvas.height=height;
  const c=canvas.getContext('2d');
  c.drawImage(image,0,0);
  const unit=Math.max(1,width/Math.max(180,canvas.getBoundingClientRect().width));
  c.lineWidth=1.25*unit;
  const boundary=11*unit;
  const circle=(x,y,r)=>{c.beginPath();c.arc(x,y,r*unit,0,Math.PI*2);};
  for(const [i,[x,y]] of [...points,...(pending?[pending]:[])].entries()){
    if(i===editing&&pending)continue;
    const ink=i===points.length||i===editing?'#ffd087':'#abffdb';
    const right=x>width-32*unit?-1:1;
    const tx=clamp(x+right*14*unit,boundary,width-boundary);
    const ty=clamp(y+(y<30*unit?1:-1)*14*unit,boundary,height-boundary);
    c.strokeStyle='#0e1a22';c.fillStyle=ink;
    c.beginPath();c.moveTo(x,y);c.lineTo(tx,ty);c.stroke();
    circle(x,y,3);c.fill();c.stroke();
    circle(tx,ty,9);c.fill();c.stroke();
    c.fillStyle='#0b1c25';c.font='bold '+(unit*11)+'px system-ui';
    c.textAlign='center';c.textBaseline='middle';c.fillText((i===points.length&&editing>=0?editing:i)+1,tx,ty);
  }
  if(cursor){
    const [x,y]=cursor;
    if(zoom){
      const radius=Math.min(40*unit,width*.21,height*.29);
      const gap=radius*1.3;
      const xx=clamp(x+(x<width/2?gap:-gap),radius+3,width-radius-3);
      const yy=clamp(y+(y<height/2?gap:-gap),radius+3,height-radius-3);
      c.save();
      c.beginPath();c.arc(xx,yy,radius,0,Math.PI*2);c.clip();
      c.fillStyle='#081820';c.fillRect(0,0,width,height);
      c.drawImage(image,xx-3*x,yy-3*y,3*width,3*height);
      c.restore();
      c.strokeStyle='#ffd087';c.lineWidth=unit*1.6;c.stroke();
      circle(xx,yy,4);c.strokeStyle='#0c1c21';c.lineWidth=3*unit;c.stroke();
      c.strokeStyle='#fff';c.lineWidth=unit;c.stroke();
      circle(xx,yy,.8);c.fillStyle='#ffc884';c.fill();
    }
    for(const [color,scale] of [['#11212a',3.4],['#fff',1.45]]){
      c.strokeStyle=color;c.lineWidth=scale*unit;
      c.beginPath();c.moveTo(x-11*unit,y);c.lineTo(x+11*unit,y);c.moveTo(x,y-11*unit);c.lineTo(x,y+11*unit);c.stroke();
    }
  }
}

// Pick visible details from the current scene and check visibility from
// the second camera. No hidden camera values go into the fit request.
function practicePairs(from,reference,goal,size){
  const [w,h]=size,pool=[],chosen=[];
  for(const row of [.18,.36,.49,.63,.79,.89]){
    for(const column of [.12,.27,.42,.51,.57,.69,.85]){
      const point=from.point(w*column,h*row);
      if(!point)continue;
      const screen=screenPoint(goal,point,size);
      if(!screen||screen[0]<w*.05||screen[0]>w*.95||screen[1]<h*.06||screen[1]>h*.94)continue;
      const seen=reference.point(...screen);
      if(!seen||Math.hypot(...point.map((v,i)=>v-seen[i]))>.015)continue;
      pool.push({point,screen});
    }
  }
  // Spread the numbered marks across the image and through the room.
  while(pool.length&&chosen.length<9){
    const score=p=>chosen.length?Math.min(...chosen.map(a=>
      distance(a.screen,p.screen)+Math.min(w*.24,Math.hypot(...p.point.map((v,i)=>v-a.point[i]))*18))):0;
    const selected=pool.reduce((a,b)=>score(a)>=score(b)?a:b);
    chosen.push(selected);
    pool.splice(pool.indexOf(selected),1);
  }
  return chosen.map(({point,screen})=>[...point,...screen].map(small));
}

export function cameraDesk($,{path,start,valid,canWalk,canShoot,walk,keep}){
  const el=name=>$('camera-'+name);
  const dialog=el('dialog');
  if(!dialog)return;
  const scene=el('scene'),target=el('target'),wipe=el('wipe');
  let session,from,photo,review,size,pending,cursor,loading,job,dragging,pairs=[],editing=-1;
  let practiceAnswer,borrowed,retry;
  const team=cameraTeam(el,{redraw,correct:reset});
  const busy=()=>!!job||!!loading;
  function tip(message,trouble=false){
    el('step').classList.toggle('rm-trouble',trouble);
    el('step').textContent=message;
  }
  function wipeImage(){
    if(review)team.draw(photo);
  }
  function redraw(){
    if(!session||!dialog.open||!from)return;
    if(review)return wipeImage();
    painted(scene,from.image,pairs.map(p=>screenPoint(session.pose,p,size)),pending?.source,!pending&&cursor,editing,dragging!=null);
    if(photo)painted(target,photo,pairs.map(p=>p.slice(3)),null,pending&&cursor,editing,dragging!=null);
  }
  function setStep(){
    const n=pairs.length,number=(editing<0?n:editing)+1,full=n===12&&editing<0;
    const active=photo&&!busy()&&!full;
    scene.setAttribute('aria-disabled',String(!active||!!pending));
    target.setAttribute('aria-disabled',String(!active||!pending));
    scene.tabIndex=active&&!pending?0:-1;
    target.tabIndex=active&&pending?0:-1;
    el('start').hidden=!!photo;
    target.hidden=!photo;
    el('controls').hidden=!photo||!!review;
    el('review').hidden=!review;
    el('images').hidden=!!review;
    el('sources').hidden=!!review;
    el('practice').hidden=!!photo;
    el('borrowed').hidden=!borrowed||!!review;
    el('caption').textContent=borrowed??'';
    el('move').disabled=busy();
    for(const name of ['open-file','demo','overlay','practice'])el(name).disabled=busy();
    el('run').hidden=!!job;
    el('stop').hidden=!job;
    el('lock').disabled=busy();
    el('run').disabled=busy()||!!pending||n<7||editing>=0;
    el('clear').disabled=el('undo').disabled=busy()||!(pending||n);
    el('undo').textContent=editing>=0?'Cancel fix':'Undo point';
    const picker=el('edit');
    picker.hidden=!n;
    picker.disabled=busy()||!!pending;
    picker.replaceChildren(new Option(n<12?'Add pair':'All pairs','-1'),...pairs.map((p,i)=>new Option('Fix pair '+(i+1),String(i))));
    picker.value=String(editing);
    el('count').textContent=n<7?n+' of 7 pairs':(n-1)+' to match · 1 to check';
    redraw();
    if(!review)tip(job?'Matching the camera…':loading?'Opening the photo on this device…':!photo?emptyTip:
      pending?'Pair '+number+' · Mark the same spot on the photo.':
      editing>=0?'Fix pair '+number+' · Mark it again on your set.':full?'Ready to match. Pair 12 is the check.':
      n>=7?'Find the camera now or add another pair. Pair '+n+' is the check.':
      'Pair '+number+' · Pick a fixed detail on your set.');
  }
  function choose(frame,position,keyboard=false){
    if(!photo||busy()||review||pairs.length===12&&editing<0)return;
    if(!!pending!==(frame===target))return tip(pending?'Mark the same spot on the photo.':'Start on the set.');
    if(!pending){
      const point=from.point(...position);
      if(!point)return tip('Choose solid geometry. Try a frame, shelf or wall corner.',true);
      if(pairs.some((p,i)=>i!==editing&&distance(position,screenPoint(session.pose,p,size))<4))return tip(duplicate,true);
      pending={source:position,point};
    }else{
      if(pairs.some((p,i)=>i!==editing&&distance(position,p.slice(3))<4))return tip(duplicate,true);
      practiceAnswer=null;
      pairs[editing<0?pairs.length:editing]=[...pending.point,...position].map(small);
      editing=-1;
      pending=null;
    }
    cursor=keyboard?position:null;
    setStep();
    if(keyboard)(pending?target:pairs.length===12?el('run'):scene).focus();
  }
  for(const canvas of [scene,target]){
    const locate=e=>{
      const r=canvas.getBoundingClientRect();
      return [(e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height];
    };
    canvas.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||canvas.tabIndex<0)return;
      canvas.setPointerCapture(e.pointerId);
      dragging=e.pointerId;
      cursor=locate(e);redraw();
    };
    canvas.onpointermove=e=>{
      if(e.pointerId!==dragging)return;
      cursor=locate(e);redraw();
    };
    canvas.onpointerup=e=>{
      if(e.pointerId!==dragging)return;
      dragging=cursor=null;
      const at=locate(e);
      if(at.every((v,i)=>v>=0&&v<=size[i]))choose(canvas,at);
      redraw();
    };
    canvas.onlostpointercapture=canvas.onpointercancel=e=>{
      if(e.pointerId!==dragging)return;
      dragging=cursor=null;redraw();
    };
    canvas.onclick=e=>{
      if(canvas.tabIndex>=0&&e.detail===0&&!e.pointerType)
        choose(canvas,cursor??size.map(v=>v/2),true);
    };
    canvas.onkeydown=e=>{
      if(busy()||canvas.tabIndex<0||dragging!=null)return;
      const step=e.shiftKey?1:Math.max(3,Math.ceil(size[0]/112));
      const move={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]};
      if(!['Enter',' '].includes(e.key)&&!Object.hasOwn(move,e.key))return;
      e.preventDefault();
      cursor??=size.map(v=>v/2);
      if(move[e.key]){
        cursor=cursor.map((v,i)=>clamp(v+move[e.key][i],1,size[i]-1));
        redraw();
      }else if(!e.repeat)choose(canvas,cursor,true);
    };
  }

  function acceptImage(image,demo=false,label=null){
    if(!valid(session))throw Error('This layout changed. Close the comparison and reopen it.');
    const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
    if(!w||!h||w/h<.5||w/h>3)throw Error('Choose one ordinary frame between 1:2 and 3:1. Crop out any borders.');
    const scale=1080/Math.max(w,h),nextSize=[Math.round(w*scale),Math.round(h*scale)];
    const next=document.createElement('canvas');
    next.width=nextSize[0];next.height=nextSize[1];
    next.getContext('2d').drawImage(image,0,0,...nextSize);
    const still=session.capture(session.pose,nextSize);
    const marks=demo?practicePairs(still,demo.reference,demo.goal,nextSize):[];
    practiceAnswer=null;
    if(demo.repair&&marks.length>=7){
      // Change only the check in this synthetic picture. Never offer an
      // answer for a creator's own photo or a manually edited set of pairs.
      const last=marks.at(-1);
      practiceAnswer=last.slice();
      last[3]=small(last[3]+(last[3]<nextSize[0]/2?1:-1)*nextSize[0]*.32);
    }
    borrowed=label;
    editing=-1;dragging=null;pairs=marks;size=nextSize;from=still;photo=next;pending=cursor=review=null;
    el('lock').checked=false;
    setStep();
    if(practiceAnswer)tip('Practice · One point has slipped. Choose Find camera, then compare Fit error with Last pair.');
    else if(demo)tip(marks.length>=7?'These numbers mark the same details. Choose Find camera to recover the practice angle.':
      'This view has few solid details. Add more pairs or try a view into the room.',marks.length<7);
  }
  function practice(repair){
    const base=session.pose;
    const goal={...base,east:base.east+.22,height:clamp(base.height-.09,.5,4.9),north:base.north-.19,
      heading:base.heading-2.5,pitch:clamp(base.pitch+1.6,-80,80),fov:clamp(base.fov*.94,26,103)};
    try{
      const reference=session.capture(goal,[1080,608]);
      acceptImage(reference.image,{goal,reference,repair});
    }catch{tip('Walk to a view of solid objects and try again.',true);}
  }
  el('demo').onclick=()=>practice(false);
  el('practice').onclick=()=>practice(true);
  el('open-file').onclick=()=>el('file').click();
  el('overlay').onclick=()=>{try{acceptImage(session.overlay);}catch(e){tip(e.message,true);}};
  el('file').onchange=async()=>{
    const file=el('file').files?.[0];
    el('file').value='';
    if(!file||busy()||!session)return;
    if(file.size>12*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))
      return tip('Choose a JPEG, PNG or WebP no larger than 12 MiB.',true);
    const request=loading={};
    setStep();
    let picture;
    try{
      picture=await createImageBitmap(file);
      if(loading!==request)return;
      loading=null;
      acceptImage(picture);
    }catch(error){
      if(loading!==request&&!picture)return;
      loading=null;setStep();
      tip(picture?error.message:'Could not open that picture. Choose a JPEG, PNG or WebP.',true);
    }finally{picture?.close();}
  };
  function reset(index=-1){
    team.reset();
    editing=index;dragging=pending=cursor=review=null;
    wipe.width=1;wipe.height=1;
    setStep();
  }
  el('edit').onchange=()=>reset(Number(el('edit').value));
  el('clear').onclick=()=>{pairs=[];practiceAnswer=null;reset();};
  el('undo').onclick=()=>{
    if(!pending&&editing<0){pairs.pop();practiceAnswer=null;}
    reset();
  };
  el('answer').onclick=()=>{
    if(!practiceAnswer||!review||!valid(session))return;
    const {camera,still}=review;
    pairs[pairs.length-1]=practiceAnswer;
    practiceAnswer=null;
    display(camera,still);
    if(review.usable)tip('The last pair is back. The camera stayed still because that pair only checks the result.');
  };
  el('gate').onclick=()=>{
    if(!review)return;
    review.wide=!review.wide;
    el('gate').setAttribute('aria-pressed',String(review.wide));
    el('gate').textContent=review.wide?'Back to reference':'See film frame';
    el('slide-box').hidden=review.wide;
    if(review.usable)tip(review.wide?'This is the 16:9 film frame. Check what fits at the top and bottom.':
      'Slide across an edge to check the alignment.');
    if(review.wide)review.movie??=session.capture(review.camera,[1152,648]).image;
    el('wipe').setAttribute('aria-label',review.wide?'Film frame in sixteen by nine':'Reference photo on the left, set from the new camera on the right');
    wipeImage();
  };
  el('slide').oninput=wipeImage;
  el('adjust').onclick=()=>reset();
  el('worst').onclick=()=>reset(review.worst);
  el('stop').onclick=()=>{
    job?.abort();job=null;setStep();tip('Stopped. Your pairs are still here.');
  };
  function display(camera,existing){
    const reading=cameraReading(camera,pairs,size);
    const still=existing??session.capture(camera,size).image;
    review={...reading,camera,still};
    const standing=canWalk(camera),clear=canShoot(camera);
    team.open({review,pairs,size,locked:el('lock').checked,walk:standing,film:clear});
    el('drill').hidden=!practiceAnswer;
    el('team').hidden=!!practiceAnswer;
    if(practiceAnswer){
      el('lesson').textContent='Pair '+pairs.length+' moved on the practice photo. Try putting it back without moving the camera.';
      el('tools').open=true;
      el('detail').value='Last pair';
    }
    el('slide').value='50';
    el('slide-box').hidden=false;
    const otherShape=Math.abs(size[0]/size[1]-16/9)>.01;
    el('gate').hidden=!otherShape;
    el('gate').setAttribute('aria-pressed','false');
    el('gate').textContent='See film frame';
    el('wipe').setAttribute('aria-label','Reference photo on the left, set from the new camera on the right');
    const px=value=>Number.isFinite(value)?value.toFixed(1)+' px':'Offscreen';
    el('angle').textContent=camera.fov.toFixed(1)+'°';
    el('error').textContent=px(review.rms);
    el('check').textContent=px(review.check);
    const pitch=Math.abs(camera.pitch)<.05?'Level':Math.abs(camera.pitch).toFixed(1)+'° '+(camera.pitch<0?'down':'up');
    el('position').textContent='Camera height '+camera.height.toFixed(2)+' m · '+pitch+
      ' · measured at '+size.join(' × ')+'.'+(otherShape?' Film keeps the width at 16:9. Check the top and bottom.':'');
    const marks=el('mark'),blocked=!review.usable||!clear;
    marks.replaceChildren();
    if(session.marks<8)marks.add(new Option('New mark','new'));
    else marks.add(new Option('Choose a mark',''));
    for(let i=0;i<session.marks;i++)marks.add(new Option('Replace mark '+(i+1),String(i)));
    el('walk').disabled=!review.usable||!standing;
    marks.disabled=blocked;
    marks.onchange=()=>{el('film').disabled=blocked||!marks.value;};
    marks.onchange();
    el('worst').hidden=reading.misses[reading.worst]<.5;
    el('worst').textContent='Fix pair '+(reading.worst+1);
    el('instruction').textContent=!review.usable?'Check pair '+(reading.worst+1)+' first. Look for a mismatched edge, a cropped photo or a different lens.':
      blocked?'This camera meets a solid object. Try a different view.':
      'Walk previews the position. Film edits the draft. Replacing a mark keeps its duration. Check the route before saving.'+
      (el('walk').disabled?' No standing room here.':'');
    setStep();
    tip(review.usable?'Slide across an edge to check the alignment.':'The match is too far off to use. Edit the pairs and try again.',!review.usable);
    el('slide').focus({preventScroll:true});
    dialog.scrollTop=0;
  }
  el('run').onclick=async()=>{
    if(busy()||pending||review||!valid(session))return;
    const data=matchInput(session.pose,size,pairs,el('lock').checked);
    try{matchingArgs(data);}catch(error){tip(error.message,true);return;}
    const controller=job=new AbortController();
    setStep();
    try{
      const response=await fetch(path+'/camera',{method:'POST',body:new URLSearchParams({alignment:JSON.stringify(data)}),
        signal:controller.signal,redirect:'error'});
      const result=await response.json();
      if(job!==controller)return;
      job=null;
      if(!response.ok||!result.camera||!valid(session)){
        setStep();tip(result.error||'Reopen this comparison from the current view.',true);return;
      }
      display(result.camera);
    }catch{
      if(controller.signal.aborted)return;
      job=review=null;setStep();tip('Could not check this camera. Check your connection and try again.',true);
    }
  };
  function apply(film){
    if(!valid(session)||!review?.usable)return tip('Close this panel and start from the current view.',true);
    const action=film?keep(review.camera,el('mark').value):walk(review.camera);
    if(action)dialog.close();
    else tip('Check room and timing limits. Try replacing an existing camera mark.',true);
  }
  el('walk').onclick=()=>apply(false);
  el('film').onclick=()=>apply(true);
  function release(){
    team.reset();
    job?.abort();
    practiceAnswer=null;
    borrowed=null;
    el('caption').textContent='';
    photo=pending=review=session=from=loading=cursor=dragging=job=null;pairs=[];editing=-1;
    for(const canvas of [scene,target,wipe])canvas.width=canvas.height=1;
  }
  dialog.onclose=()=>{if(!dialog.open)release();};
  el('close').onclick=()=>dialog.close();
  el('open').onclick=openDialog;
  function hold(frame){
    retry=frame;
    el('open').textContent=frame?'Retry frame B':'Match a photo';
  }
  el('move').onclick=()=>{
    if(!borrowed||busy()||review)return;
    hold({image:photo,label:borrowed});
    dialog.close();
    el('open').focus();
  };
  window.addEventListener('pagehide',()=>{hold(null);if(dialog.open)dialog.close();release();});
  window.addEventListener('resize',redraw);
  return {useFrame(image,label){
    if(dialog.open||retry)throw Error();
    openDialog();
    if(!dialog.open)throw Error();
    acceptImage(image,false,label);
  }};

  function openDialog(){
    if(dialog.open)return;
    release();session=start();
    if(!session)return;
    el('overlay').hidden=!session.overlay;
    size=[1080,608];
    try{from=session.capture(session.pose,size);}
    catch{release();return;}
    dialog.showModal();setStep();dialog.scrollTop=0;
    if(retry){
      const {image,label}=retry;
      hold(null);
      try{acceptImage(image,false,label);}catch(error){tip(error.message,true);}
    }
  };
}
