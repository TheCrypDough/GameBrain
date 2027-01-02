import {movieStudy} from './reel-readings.mjs';
import {lookChoices,description,identity,movieFile,fits,nameOf} from './reel-choices.mjs';

const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));

export function reelRange({fps,total,at,length,frame},choice){
  const shot=choice==='shot';
  const left=shot?at:0,right=shot?at+length:total;
  const count=Math.min(right-left,fps*(shot?30:Number(choice)));
  const first=clamp(frame-Math.floor(count/2),left,right-count);
  const until=first+count;
  return {first,until,start:Math.max(first,at),end:Math.min(until,at+length)};
}

export function lightReel(get,form,stop,apply){
  const modal=get('reel'),duration=get('length'),mix=get('mix'),open=get('motion');
  const render=get('render'),compare=get('unchanged'),flip=get('flip'),cancel=get('cancel');
  const status=get('message'),save=get('download'),video=get('movie');
  const movies=new Map(),title=get('name');
  let job,scene,range,active,adjusted,pinning,seekTarget=0;
  const position=()=>video.readyState>=1?video.currentTime:seekTarget;
  const meter=movieStudy(get,movies,view);
  const choices=lookChoices(get,movies,{
    view:key=>view(key,position()),
    render:other=>build(other),
    forget(key,first){
      const old=movies.get(key);
      movies.delete(key);
      meter.update(scene,range);
      choices.buttons();
      view(first,position());
      URL.revokeObjectURL(old.url);
      status.textContent=old.saved?'Removed this preview. The project pin is safe.':'Removed this preview.';
      video.focus({preventScroll:true});
    },
    apply(other){
      modal.close();
      apply(other.version,other.full);
      get('motion').focus();
    }
  });
  function controls(){
    const take=movies.get(active),writing=!!job&&pinning;
    choices.sync(active,!!job);
    meter.sync(active,!!job,adjusted);
    get('reserve').hidden=!take?.proof||!!take.saved||!!job||video.readyState<2;
    get('result').hidden=!take?.saved;
    duration.disabled=mix.disabled=writing;
    get('back').disabled=writing;
    flip.disabled=!!job||video.readyState<2;
    flip.hidden=!movies.has('base');
    get('jump').disabled=!!job||video.readyState<2;
    compare.hidden=!!job||!active||!flip.hidden;
    cancel.textContent=writing?'Stop waiting':'Cancel';
    cancel.hidden=!job;
    render.hidden=!!job||!!active;
  }
  function pinInfo(take){
    const {saved}=take;
    for(const key of ['film','play','take','asset']){
      const link=key==='asset'?saved?.link:saved?.[key];
      const anchor=get(key);
      anchor.hidden=!link;
      if(link)anchor.href=link;else anchor.removeAttribute('href');
    }
    get('named').textContent=saved?take.title:'';
  }
  title.oninput=()=>{
    const take=movies.get(active);
    if(take?.scene&&!take.saved&&!job)take.title=title.value;
  };
  async function reserve(){
    const take=movies.get(active);
    if(job||!modal.open||get('reserve').hidden||!take?.proof||take.saved)return;
    if(!title.value.trim()){
      status.textContent='Give this shot a title first.';
      title.focus();
      return;
    }
    const controller=job=new AbortController();
    take.title=title.value.trim();
    const body=new URLSearchParams(take.proof.body);
    body.set('trialTitle',take.title);
    body.set('pinTrial',take.proof.key);
    pinning=true;
    video.pause();
    controls();
    cancel.focus({preventScroll:true});
    status.textContent='Checking the picture, sound and timing against your preview before pinning…';
    try{
      const response=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},redirect:'error',body,signal:controller.signal});
      const value=await response.json();
      if(job!==controller)return;
      if(!response.ok||!value.link)throw Error(value.error||'Check the Library before trying again.');
      take.saved=value;
      pinInfo(take);
      status.textContent='Pinned to this project. Your cut is unchanged.';
    }catch(error){
      if(job!==controller)return;
      status.textContent=error.message;
    }finally{
      if(job===controller){
        job=null;pinning=false;
        controls();
        (take.saved?get('asset'):get('pin')).focus({preventScroll:true});
      }
    }
  }
  function unload(){
    job?.abort();job=null;
    video.pause();
    video.onloadedmetadata=video.onloadeddata=video.onerror=null;
    video.removeAttribute('src');video.load();
    for(const take of movies.values())URL.revokeObjectURL(take.url);
    movies.clear();active=adjusted=null;pinning=false;seekTarget=0;
    choices.reset();
    meter.reset();
    get('reserve').open=false;
    pinInfo({});
    save.removeAttribute('href');
    get('player').hidden=true;
    status.textContent='';
    controls();
  }
  function reset(){
    if(modal.open)modal.close();
    unload();
    scene=null;open.disabled=true;
  }
  function setup(){
    unload();
    range=reelRange(scene,duration.value);
    const {first,until,start,end}=range;
    get('settings').textContent='Shot '+scene.number+' · '+description(scene);
    get('timing').textContent='Watch f'+first+'–'+(until-1)+' · '+((until-first)/scene.fps).toFixed(2)+' s. '+
      'Adjust only shot '+scene.number+' at f'+start+'–'+(end-1)+'.';
  }
  function view(key,seconds){
    const take=movies.get(key);
    active=key;
    status.textContent='';
    video.pause();
    seekTarget=clamp(seconds,0,(range.until-range.first-1)/scene.fps);
    video.onloadedmetadata=()=>{video.currentTime=seekTarget;};
    video.onerror=()=>{
      if(!active)return;
      status.textContent='This browser cannot play the clip. Save the adjusted MP4 to review it.';
      if(!job)flip.disabled=false;
    };
    video.src=take.url;
    const corrected=!!take.scene;
    if(corrected){
      adjusted=key;
      title.value=take.title;
      save.href=take.url;
      save.download=movieFile(take.scene,range);
    }
    const other=movies.get(adjusted).scene;
    pinInfo(take);
    get('settings').textContent='Shot '+scene.number+' · '+(corrected?'':'Comparing with ')+description(other);
    get('edition').textContent=corrected?'Adjusted':'Original';
    get('player').hidden=false;
    flip.textContent=corrected?'See original':'See adjusted';
    controls();
    video.onloadeddata=controls;
  }
  async function build(option){
    if(job||!modal.open)return;
    if(option&&!fits(movies,0)){
      status.textContent='Four looks are ready. Remove an alternative to make room for another.';
      return;
    }
    const controller=job=new AbortController();
    const {first,until}=range;
    const {frame,fps,number}=scene;
    const body=new URLSearchParams({stamp:form.elements.stamp.value,rate:String(fps),first:String(first),until:String(until)});
    const key=option?identity(option):'base';
    if(option){
      body.set('gradeFrame',String(frame));
      if(option.version){
        body.set('gradeVersion',option.version.id);
        if(option.full)body.set('treatment','full');
      }else{
        body.set('light',String(option.light));
        body.set('warmth',String(option.warmth));
      }
    }
    if(mix.checked)body.set('audio','include');
    stop();video.pause();
    const time=active?position():0;
    controls();
    cancel.focus({preventScroll:true});
    status.textContent=option?(option.full?'Applying the full look frame by frame…':'Rendering your correction on the Studio host…'):'Rendering the same range without the correction…';
    try{
      const response=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},redirect:'error',body,signal:controller.signal});
      if(!response.ok)throw Error((await response.json()).error||'Check the saved cut and try again.');
      if(response.headers.get('content-type')!=='video/mp4')throw Error('The Studio host did not return an MP4.');
      const movie=await response.blob();
      if(job!==controller)return;
      if(option&&!fits(movies,movie.size))throw Error('These adjusted clips would exceed 96 MiB. Remove an alternative or try a shorter range.');
      const take={scene:option,bytes:movie.size,url:URL.createObjectURL(movie)};
      if(option){
        const receipt=response.headers.get('X-GameBrain-Review');
        if(receipt)take.proof={key:receipt,body:body.toString()};
        take.title='Shot '+number+' · f'+first+'–'+(until-1)+(option.version?' · '+nameOf(option):'');
      }
      if(!active)choices.begin(key);
      movies.set(key,take);
      meter.update(scene,range);
      choices.buttons();
      view(key,time);
      video.focus({preventScroll:true});
    }catch(error){
      if(job!==controller)return;
      status.textContent=error.message;
    }finally{
      if(job===controller){
        job=null;controls();
        if(status.textContent)(active?video:render).focus({preventScroll:true});
      }
    }
  }
  open.onclick=()=>{
    if(!scene||open.disabled)return;
    stop();
    const audio=form.elements.audio;
    get('sound').hidden=!audio;
    mix.checked=!!audio?.checked;
    setup();
    modal.showModal();
  };
  duration.onchange=mix.onchange=setup;
  get('pin').onclick=reserve;
  title.onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();reserve();}};
  render.onclick=()=>build(scene);
  compare.onclick=()=>build(null);
  flip.onclick=()=>{if(!job)view(active==='base'?adjusted:'base',position());};
  get('jump').onclick=()=>{video.pause();video.currentTime=(scene.frame-range.first)/scene.fps;};
  cancel.onclick=()=>{
    if(!job)return;
    const writing=pinning;
    job.abort();job=null;pinning=false;
    controls();
    (writing?get('pin'):active?video:render).focus();
    status.textContent=writing?'Stopped waiting. Check the Library before retrying.':'Render canceled.';
  };
  get('back').onclick=()=>modal.close();
  modal.oncancel=event=>{if(pinning){event.preventDefault();cancel.click();}};
  modal.onclose=()=>{if(!modal.open)unload();};
  document.addEventListener('play',event=>{if(event.target!==video)video.pause();},true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)video.pause();});
  return {
    reset,
    update(info){
      if(modal.open)reset();
      scene=info;
      open.disabled=!info;
    }
  };
}
