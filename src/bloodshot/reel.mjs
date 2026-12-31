const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));

export function reelRange({fps,total,at,length,frame},choice){
  const shot=choice==='shot';
  const left=shot?at:0,right=shot?at+length:total;
  const count=Math.min(right-left,fps*(shot?30:Number(choice)));
  const first=clamp(frame-Math.floor(count/2),left,right-count);
  const until=first+count;
  return {first,until,start:Math.max(first,at),end:Math.min(until,at+length)};
}

export function lightReel(get,form,stop){
  const modal=get('reel'),duration=get('length'),mix=get('mix'),open=get('motion');
  const render=get('render'),compare=get('unchanged'),flip=get('flip'),cancel=get('cancel');
  const status=get('message'),save=get('download'),video=get('movie');
  const urls=new Map();
  const title=get('name');
  let job,scene,range,active,proof,saved,pinning;
  function showProject(){
    const adjusted=active==='trial'&&!!proof;
    get('reserve').hidden=!adjusted||!!saved||!!job||video.readyState<2;
    get('result').hidden=!adjusted||!saved;
    const writing=!!job&&pinning;
    duration.disabled=mix.disabled=writing;
    get('back').disabled=writing;
    flip.disabled=writing||video.readyState<2;
    cancel.textContent=writing?'Stop waiting':'Cancel';
  }
  async function reserve(){
    if(job||!modal.open||get('reserve').hidden||active!=='trial'||!proof||saved)return;
    if(!title.value.trim()){
      status.textContent='Give this shot a title first.';
      title.focus();
      return;
    }
    const controller=job=new AbortController();
    const body=new URLSearchParams(proof.body);
    body.set('trialTitle',title.value.trim());
    body.set('pinTrial',proof.key);
    pinning=true;
    video.pause();
    cancel.hidden=false;
    compare.hidden=true;
    showProject();
    cancel.focus({preventScroll:true});
    status.textContent='Checking the picture, sound and timing against your preview before pinning…';
    try{
      const response=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},redirect:'error',body,signal:controller.signal});
      const value=await response.json();
      if(job!==controller)return;
      if(!response.ok||!value.link)throw Error(value.error||'Check the Library before trying again.');
      saved=true;
      get('asset').href=value.link;
      for(const key of ['film','play']){
        get(key).hidden=!value[key];
        if(value[key])get(key).href=value[key];
      }
      get('named').textContent=title.value.trim();
      status.textContent='Pinned to this project. Your cut is unchanged.';
    }catch(error){
      if(job!==controller)return;
      status.textContent=error.message;
    }finally{
      if(job===controller){
        job=null;pinning=false;
        cancel.hidden=true;
        compare.hidden=urls.has('base');
        showProject();
        (saved?get('asset'):get('pin')).focus({preventScroll:true});
      }
    }
  }
  function unload(){
    job?.abort();job=null;
    video.pause();
    video.onloadedmetadata=video.onloadeddata=video.onerror=null;
    video.removeAttribute('src');video.load();
    for(const url of urls.values())URL.revokeObjectURL(url);
    urls.clear();active=null;proof=null;saved=pinning=false;
    get('reserve').open=false;
    for(const key of ['asset','film','play'])get(key).removeAttribute('href');
    showProject();
    save.removeAttribute('href');
    get('player').hidden=true;
    render.hidden=false;cancel.hidden=true;
    compare.hidden=flip.hidden=true;
    status.textContent='';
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
    title.value='Shot '+scene.number+' · f'+first+'–'+(until-1);
    get('timing').textContent='Watch f'+first+'–'+(until-1)+' · '+((until-first)/scene.fps).toFixed(2)+' s. '+
      'Adjust only shot '+scene.number+' at f'+start+'–'+(end-1)+'.';
  }
  function view(which,seconds){
    const corrected=which==='trial';
    active=which;
    status.textContent='';
    video.pause();
    video.onloadedmetadata=()=>{
      video.currentTime=clamp(seconds,0,(range.until-range.first-1)/scene.fps);
    };
    video.onerror=()=>{flip.disabled=false;if(active)status.textContent='This browser cannot play the clip. Save the adjusted MP4 to review it.';};
    video.src=urls.get(which);
    get('edition').textContent=corrected?'Adjusted':'Original';
    get('player').hidden=false;
    flip.textContent=corrected?'See original':'See adjusted';
    compare.hidden=urls.has('base');
    flip.hidden=!compare.hidden;
    flip.disabled=get('jump').disabled=true;
    showProject();
    video.onloadeddata=()=>{get('jump').disabled=false;showProject();};
  }
  async function build(which){
    if(job||!modal.open)return;
    const controller=job=new AbortController();
    const corrected=which==='trial';
    const {first,until}=range;
    const {frame,light,warmth,fps,number,version}=scene;
    const body=new URLSearchParams({stamp:form.elements.stamp.value,rate:String(fps),first:String(first),until:String(until)});
    if(corrected){
      body.set('gradeFrame',String(frame));
      if(version){
        body.set('gradeVersion',version.id);
        if(scene.full)body.set('treatment','full');
      }
      else{
        body.set('light',String(light));
        body.set('warmth',String(warmth));
      }
    }
    if(mix.checked)body.set('audio','include');
    stop();video.pause();
    render.hidden=compare.hidden=true;
    showProject();
    cancel.hidden=false;
    cancel.focus({preventScroll:true});
    status.textContent=corrected?(scene.full?'Applying the full look frame by frame…':'Rendering your correction on the Studio host…'):'Rendering the same range without the correction…';
    try{
      const response=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},redirect:'error',body,signal:controller.signal});
      if(!response.ok)throw Error((await response.json()).error||'Check the saved cut and try again.');
      if(response.headers.get('content-type')!=='video/mp4')throw Error('The Studio host did not return an MP4.');
      const movie=await response.blob();
      if(job!==controller)return;
      urls.set(which,URL.createObjectURL(movie));
      if(corrected){
        const key=response.headers.get('X-GameBrain-Review');
        if(key)proof={key,body:body.toString()};
        save.href=urls.get('trial');
        save.download='shot-'+number+'_f'+first+'-f'+(until-1)+
          (version?(scene.full?'_full-look-v':'_look-v')+version.version:'_light'+light+'_warmth'+warmth)+'.mp4';
      }
      status.textContent='';
      view(which,corrected?0:video.currentTime);
      video.focus({preventScroll:true});
    }catch(error){
      if(job!==controller)return;
      status.textContent=error.message;
      const retry=corrected?render:compare;
      retry.hidden=false;
      retry.focus({preventScroll:true});
    }finally{
      if(job===controller){job=null;cancel.hidden=true;showProject();}
    }
  }
  open.onclick=()=>{
    if(!scene||open.disabled)return;
    stop();
    const audio=form.elements.audio;
    get('sound').hidden=!audio;
    mix.checked=!!audio?.checked;
    get('settings').textContent='Shot '+scene.number+
      (scene.version?(scene.full?' · Full look v':' · Look v')+scene.version.version+' · '+scene.version.name:' · Light '+scene.light+' · Warmth '+scene.warmth);
    setup();
    modal.showModal();
  };
  duration.onchange=mix.onchange=setup;
  get('pin').onclick=reserve;
  title.onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();reserve();}};
  render.onclick=()=>build('trial');
  compare.onclick=()=>build('base');
  flip.onclick=()=>view(active==='trial'?'base':'trial',video.currentTime);
  get('jump').onclick=()=>{video.pause();video.currentTime=(scene.frame-range.first)/scene.fps;};
  cancel.onclick=()=>{
    if(pinning){
      job.abort();job=null;pinning=false;
      cancel.hidden=true;
      compare.hidden=urls.has('base');
      showProject();
      get('pin').focus();
      status.textContent='Stopped waiting. Check the Library before retrying.';
      return;
    }
    const retry=active?compare:render;
    job?.abort();job=null;
    cancel.hidden=true;
    retry.hidden=false;
    retry.focus();
    showProject();
    status.textContent='Render canceled.';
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
