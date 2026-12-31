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
  let job,scene,range,active;
  function unload(){
    job?.abort();job=null;
    video.pause();
    video.onloadedmetadata=video.onloadeddata=video.onerror=null;
    video.removeAttribute('src');video.load();
    for(const url of urls.values())URL.revokeObjectURL(url);
    urls.clear();active=null;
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
    get('timing').textContent='Watch f'+first+'–'+(until-1)+' · '+((until-first)/scene.fps).toFixed(2)+' s. '+
      'Adjust only shot '+scene.number+' at f'+start+'–'+(end-1)+'.';
  }
  function view(which,seconds){
    const corrected=which==='trial';
    active=which;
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
    video.onloadeddata=()=>{flip.disabled=get('jump').disabled=false;};
  }
  async function build(which){
    if(job||!modal.open)return;
    const controller=job=new AbortController();
    const corrected=which==='trial';
    const {first,until}=range;
    const {frame,light,warmth,fps,number}=scene;
    const body=new URLSearchParams({stamp:form.elements.stamp.value,rate:String(fps),first:String(first),until:String(until)});
    if(corrected)for(const [key,value] of Object.entries({gradeFrame:frame,light,warmth}))body.set(key,String(value));
    if(mix.checked)body.set('audio','include');
    stop();video.pause();
    render.hidden=compare.hidden=true;
    cancel.hidden=false;
    cancel.focus({preventScroll:true});
    status.textContent=corrected?'Rendering your correction on the Studio host…':'Rendering the same range without the correction…';
    try{
      const response=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},redirect:'error',body,signal:controller.signal});
      if(!response.ok)throw Error((await response.json()).error||'Check the saved cut and try again.');
      if(response.headers.get('content-type')!=='video/mp4')throw Error('The Studio host did not return an MP4.');
      const movie=await response.blob();
      if(job!==controller)return;
      urls.set(which,URL.createObjectURL(movie));
      if(corrected){
        save.href=urls.get('trial');
        save.download='shot-'+number+'_f'+first+'-f'+(until-1)+'_light'+light+'_warmth'+warmth+'.mp4';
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
      if(job===controller){job=null;cancel.hidden=true;}
    }
  }
  open.onclick=()=>{
    if(!scene||open.disabled)return;
    stop();
    const audio=form.elements.audio;
    get('sound').hidden=!audio;
    mix.checked=!!audio?.checked;
    get('settings').textContent='Shot '+scene.number+' · Light '+scene.light+' · Warmth '+scene.warmth;
    setup();
    modal.showModal();
  };
  duration.onchange=mix.onchange=setup;
  render.onclick=()=>build('trial');
  compare.onclick=()=>build('base');
  flip.onclick=()=>view(active==='trial'?'base':'trial',video.currentTime);
  get('jump').onclick=()=>{video.pause();video.currentTime=(scene.frame-range.first)/scene.fps;};
  cancel.onclick=()=>{
    const retry=active?compare:render;
    job?.abort();job=null;
    cancel.hidden=true;
    retry.hidden=false;
    retry.focus();
    status.textContent='Render canceled.';
  };
  get('back').onclick=()=>modal.close();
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
