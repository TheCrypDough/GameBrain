// Used unchanged in the rehearsal and its offline movie. Only the pixels
// that received visible ink can respond. The original PNG stays behind.
export function playPrint(root,data,url,jump,practice){
  const get=k=>root.querySelector('[data-press-'+k+']');
  const movie=get('movie'),play=get('start'),act=get('act'),pass=get('pass');
  const scrub=get('time'),notice=get('notice'),state=get('outcome');
  const {copy,hits,fps,width,height}=data;
  const tail=get('ending'),skip=get('skip'),tip=get('tip');
  const hint=tip.textContent;
  const last=hits.length-1;
  let finished=false,stopped=false,frame=0,step,run=0;
  const clock=t=>Math.min(last,Math.max(0,Math.floor((t+.000001)*fps)));
  function show(i){
    if(stopped||finished)return;
    frame=i;
    act.disabled=!hits[i]||movie.seeking||movie.readyState<2;
    scrub.value=String(i);
    scrub.setAttribute('aria-valuetext','Frame '+(i+1)+' of '+hits.length+(act.disabled?'':' · Action available'));
    get('count').textContent=(i+1)+' / '+hits.length;
  }
  function watch(){
    if(stopped||finished||movie.paused)return;
    if(movie.requestVideoFrameCallback){
      step=movie.requestVideoFrameCallback((_,info)=>{
        if(!movie.seeking)show(clock(info.mediaTime));
        watch();
      });
    }else{
      step=requestAnimationFrame(()=>{if(!movie.seeking)show(clock(movie.currentTime));watch();});
    }
  }
  function halt(){
    run++;
    if(step!==undefined){
      if(movie.requestVideoFrameCallback)movie.cancelVideoFrameCallback(step);
      else cancelAnimationFrame(step);
    }
    step=undefined;
    movie.pause();
    play.textContent=finished?'Play again':'Play';
  }
  function closeShot(){
    tail.onended=tail.onplay=tail.onerror=null;
    if(!tail.hidden){
      tail.pause();
      tail.removeAttribute('src');
      tail.load();
    }
    tail.hidden=skip.hidden=true;
    movie.hidden=false;
  }
  function finishShot(reason){
    closeShot();
    tip.textContent=reason;
    play.focus({preventScroll:true});
  }
  function ending(shot){
    const id=run;
    tail.onended=()=>{skip.hidden=true;tip.textContent='Play again to try the other choice.';};
    tail.onplay=()=>{skip.hidden=false;tip.textContent='';};
    tail.onerror=()=>finishShot('This ending could not play. The choice still counts.');
    tail.muted=movie.muted;
    tail.src=shot.url??'data:video/mp4;base64,'+shot.movie;
    tail.hidden=skip.hidden=false;
    movie.hidden=true;
    tail.play().catch(()=>{
      if(id===run&&!tail.hidden)tip.textContent='Press Play on the video to watch this ending.';
    });
  }
  skip.onclick=()=>finishShot('Ending skipped. Your choice still counts.');
  function choose(found,method){
    if(stopped||finished||found&&(act.disabled||movie.seeking||!hits[frame]))return;
    practice?.(method);
    finished=true;
    halt();
    if(jump)return jump(found?'found':'missed');
    act.hidden=pass.hidden=scrub.disabled=true;
    state.textContent=found?'Answered':'Passed by';
    notice.textContent=found?copy.found:copy.missed;
    get('rail').hidden=get('sound').hidden=true;
    tip.textContent='Play again to try the other choice.';
    const shot=data.endings?.[found?'found':'missed'];
    if(shot)ending(shot);
    play.focus({preventScroll:true});
  }
  function begin(){
    closeShot();
    tip.textContent=hint;
    get('rail').hidden=false;
    get('sound').hidden=!data.sound;
    finished=false;
    act.hidden=pass.hidden=scrub.disabled=false;
    notice.textContent=copy.prompt;
    state.textContent='Your choice';
    show(0);
  }
  movie.onclick=event=>{
    const patch=hits[frame];
    if(stopped||finished||movie.seeking||movie.readyState<2)return;
    if(!patch||act.disabled)return practice?.('closed');
    const rect=movie.getBoundingClientRect();
    const scale=Math.min(rect.width/width,rect.height/height);
    if(!scale)return;
    const x=Math.floor((event.clientX-rect.left-rect.width/2)/scale+width/2)-patch.x;
    const y=Math.floor((event.clientY-rect.top-rect.height/2)/scale+height/2)-patch.y;
    if(x<0||x>=patch.w||y<0||y>=patch.h)return practice?.('miss');
    const i=y*patch.w+x;
    if(atob(patch.bits).charCodeAt(i>>3)&(1<<(i&7)))choose(true,'ink');
    else practice?.('miss');
  };
  movie.onloadeddata=()=>{
    play.disabled=false;
    if(!finished){scrub.disabled=false;show(clock(movie.currentTime));}
  };
  movie.onseeking=()=>{act.disabled=true;};
  movie.onseeked=()=>show(clock(movie.currentTime));
  movie.onended=()=>choose(false,'wait');
  movie.onpause=()=>{if(movie.paused&&!movie.ended&&!finished)halt();};
  movie.onerror=()=>{
    halt();
    act.disabled=play.disabled=scrub.disabled=true;
    if(jump)return jump(null);
    notice.textContent='Open this shot in a browser that plays H.264 movies.';
  };
  act.onclick=()=>choose(true,'button');
  pass.onclick=()=>choose(false,'pass');
  play.onclick=async()=>{
    if(!movie.paused){halt();return;}
    if(finished){movie.currentTime=0;begin();}
    const id=++run;
    play.textContent='Pause';
    notice.textContent=copy.prompt;
    try{
      await movie.play();
      if(id===run)watch();
    }catch{
      if(id===run){halt();notice.textContent='Press Play to try again.';}
    }
  };
  scrub.max=String(last);
  scrub.oninput=()=>{
    halt();
    const frame=Number(scrub.value);
    movie.currentTime=(frame+.2)/fps;
    show(frame);
  };
  get('sound').hidden=!data.sound;
  get('sound').onclick=()=>{
    movie.muted=!movie.muted;
    get('sound').textContent=movie.muted?'Unmute':'Mute';
  };
  act.textContent=copy.action;
  movie.muted=false;
  get('sound').textContent='Mute';
  play.textContent='Play';
  begin();
  play.disabled=act.disabled=scrub.disabled=true;
  movie.src=url;
  return ()=>{
    stopped=true;
    closeShot();
    skip.onclick=null;
    tip.textContent=hint;
    halt();
    for(const name of ['click','loadeddata','seeking','seeked','ended','pause','error'])movie['on'+name]=null;
    play.onclick=act.onclick=pass.onclick=scrub.oninput=get('sound').onclick=null;
    movie.removeAttribute('src');movie.load();
    notice.textContent=state.textContent='';
  };
}

export const printBody=`<section class="dot-player print-player" aria-label="Playable print">
  <div class="dot-stage">
    <video data-press-movie playsinline preload="auto" aria-label="Movie with a selectable print"></video>
    <video data-press-ending playsinline controls hidden aria-label="Ending"></video>
  </div>
  <div class="dot-words" aria-live="polite">
    <span data-press-outcome></span><p data-press-notice></p>
  </div>
  <div class="dot-time" data-press-rail>
    <input type="range" min="0" value="0" step="1" data-press-time aria-label="Choose a frame">
    <small data-press-count></small>
  </div>
  <div class="dot-actions">
    <button type="button" data-press-start>Play</button>
    <button type="button" data-press-act></button>
    <button type="button" data-press-pass>Let it pass</button>
    <button type="button" data-press-sound>Mute</button>
    <button type="button" data-press-skip hidden>Skip ending</button>
  </div>
  <small data-press-tip>When the button lights up, tap the print or use the button. Pause or drag the timeline for more time.</small>
</section>`;

export const printStyle=`
.print-player .dot-stage [data-press-movie]{pointer-events:auto;cursor:crosshair;touch-action:manipulation}
.print-player .dot-stage [data-press-ending]{pointer-events:auto}
.print-player [data-press-tip]:empty{display:none}
.print-player .dot-actions button{overflow-wrap:anywhere;min-width:44px;max-width:100%}
.print-player [data-press-act]{background:var(--lamp);border-color:transparent;color:#17130c}
.print-player [data-press-act]:disabled{cursor:default}
.print-player [data-press-start]{background:var(--sea);color:#0c1c18;border-color:transparent}
`;
export function printProgram(){
  return '('+playPrint.toString().replaceAll('\r\n','\n')+
    ')(document.querySelector(".print-player"),JSON.parse(document.querySelector("#positions").textContent),document.querySelector("#movie").textContent);';
}
