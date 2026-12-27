import {frameTime} from '../frame-notes/notes.mjs';
import {filmControls} from '../film-print/controls.mjs';
import {wireIntake} from './reel-add.mjs';
import {wireSoundComparison} from './reel-listen.mjs';
import {continuousTake} from './reel-span.mjs';

const lab=document.querySelector('[data-reel]');
window.addEventListener('pageshow',event=>{
  if(!event.persisted&&location.hash==='#film')lab.querySelector('#film')?.scrollIntoView({block:'start'});
});
function wireEffects(form){
  const effects=[...form.querySelectorAll('[data-effect]')];
  if(!effects.length)return;
  for(const group of effects){
    const select=group.querySelector('select');
    const [at,level]=group.querySelectorAll('input');
    const audio=group.querySelector('audio'),note=group.querySelector('small');
    const start=Number(group.dataset.start),end=Number(group.dataset.end);
    function timing(){
      if(at.disabled)return;
      if(!at.validity.valid)note.textContent='Use a whole frame from 0 to '+(end-start-1)+'.';
      else if(!level.validity.valid)note.textContent='Choose a level from 1 to 100%.';
      else note.textContent='Starts at F'+(start+at.valueAsNumber)+' in the film · stops by F'+(end-1)+'.';
    }
    function receive(){
      const url=select.selectedOptions[0]?.dataset.src;
      audio.pause();
      audio.hidden=group.querySelector('[data-effect-controls]').hidden=at.disabled=level.disabled=!url;
      if(url)audio.src=url;
      else audio.removeAttribute('src');
      audio.load();
      note.textContent=select.value?'':'Pin the original sound or choose another option.';
      timing();
    }
    select.onchange=receive;
    at.oninput=level.oninput=timing;
    receive();
    window.addEventListener('pageshow',event=>{if(event.persisted)receive()});
  }
  const players=[...lab.querySelectorAll('video,audio')];
  const stop=except=>{for(const item of players)if(item!==except)item.pause()};
  for(const player of players)player.addEventListener('play',()=>stop(player));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  window.addEventListener('pagehide',()=>stop());
  form.addEventListener('submit',()=>stop());
}

const form=lab.querySelector('[data-print-film]');
if(form){
  const controls=[...form.querySelectorAll('[data-picture] select')];
  wireEffects(form);
  const {present:showFill,useExample}=continuousTake(form,controls,refresh,lab.querySelector('[data-reel-example]'));
  let audition;
  function stopPreview(){
    if(!audition)return;
    audition.video.pause();
    audition=null;
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPreview()});
  window.addEventListener('pagehide',stopPreview);
  function refresh(select,changed=false){
    const panel=select.closest('[data-picture]'),img=panel.querySelector('img');
    const card=panel.querySelector('blockquote');
    const message=panel.querySelector('[data-warning]');
    const {preview:file,clip}=select.selectedOptions[0]?.dataset??{};
    message.textContent='';
    panel.querySelector('[data-pin-note]').textContent='';
    img.hidden=true;
    card.hidden=!!file||!!clip;
    img.onload=()=>{if(img.getAttribute('src')===file)img.hidden=false};
    img.onerror=()=>{if(img.getAttribute('src')===file)message.textContent='Cannot preview this still. Check its Library pin or choose another picture.'};
    if(file)img.src=file;
    else img.removeAttribute('src');
    const video=panel.querySelector('[data-shot-clip]');
    if(!video)return;
    const trim=panel.querySelector('[data-clip-trim]');
    const from=trim.querySelector('[type=number]'),sound=trim.querySelector('[type=checkbox]');
    const start=trim.querySelector('[data-start-here]'),range=trim.querySelector('[data-range]');
    const play=trim.querySelector('[data-play-range]');
    const count=Number(trim.dataset.length);
    if(audition?.video===video)stopPreview();
    video.pause();
    video.onloadedmetadata=video.onerror=null;
    const silent=select.selectedOptions[0]?.hasAttribute('data-camera-clip');
    trim.hidden=video.hidden=from.disabled=!clip;
    sound.disabled=!clip||silent;
    sound.closest('label').hidden=!!silent;
    if(silent)sound.checked=false;
    start.disabled=play.disabled=true;
    if(changed){
      from.value='0';
      sound.checked=false;
      video.muted=true;
    }
    if(!clip){
      showFill();
      if(video.hasAttribute('src')){
        video.removeAttribute('src');
        video.load();
      }
      return;
    }
    function update(seek){
      showFill();
      const first=from.valueAsNumber,end=first+count;
      range.textContent=from.validity.valid?'Use F'+first+'–'+(end-1)+' · '+count+' frames':'Enter a whole start frame.';
      if(!video.readyState)return;
      const fits=!Number.isFinite(video.duration)||video.duration*24+.01>=end;
      play.disabled=from.disabled||!from.validity.valid||!fits;
      message.textContent=from.validity.valid&&!fits?'This start may run past the clip. Move earlier or choose longer footage.':'';
      if(seek&&from.validity.valid){
        video.pause();
        video.currentTime=frameTime({fps:24,duration:video.duration},first);
      }
    }
    from.oninput=()=>{video.pause();update(false)};
    from.onchange=()=>update(true);
    sound.onchange=()=>{video.muted=!sound.checked;showFill()};
    // This is a local timing preview. The renderer makes the precise cut
    // after resampling to 24 fps, even when the source uses another clock.
    play.onclick=async()=>{
      if(!video.readyState||!from.validity.valid)return;
      const first=from.valueAsNumber,end=(first+count)/24;
      for(const other of lab.querySelectorAll('video'))other.pause();
      const active=audition={video};
      video.currentTime=first/24;
      video.muted=!sound.checked;
      try{await video.play()}catch(error){
        if(error.name!=='AbortError')message.textContent='Cannot play this range here. Use the video controls to check your footage.';
        return;
      }
      function follow(){
        if(audition!==active)return;
        if(video.ended||video.currentTime>=end-1/48){
          stopPreview();
          video.currentTime=frameTime({fps:24,duration:video.duration},first+count-1);
        }else if(video.paused)audition=null;
        else requestAnimationFrame(follow);
      }
      follow();
    };
    start.onclick=()=>{
      if(!video.readyState)return;
      video.pause();
      from.value=String(Math.floor(video.currentTime*24+.0001));
      update(true);
    };
    video.onloadedmetadata=()=>{
      start.disabled=from.disabled;
      update(true);
    };
    video.onerror=()=>{
      showFill();
      start.disabled=play.disabled=true;
      message.textContent='No preview here. Set the start frame by number or choose a different clip.';
    };
    video.src=clip;
    update(false);
  }
  wireIntake(lab,form,controls,useExample);
  for(const select of controls){
    select.onchange=()=>refresh(select,true);
    refresh(select);
  }
  window.addEventListener('pageshow',event=>{if(event.persisted)controls.forEach(select=>refresh(select))});
  form.addEventListener('submit',()=>{
    stopPreview();
    form.querySelectorAll('video').forEach(video=>video.pause());
  });
}
function wireLesson(form){
  const box=lab.querySelector('.ms-moon');
  if(!box)return;
  const video=lab.querySelector('[data-film-output] video');
  const contact=box.querySelector('[data-contact]');
  contact.hidden=false;
  contact.onclick=()=>{
    video.pause();
    video.currentTime=frameTime({fps:24,duration:165/24},72);
    video.focus({preventScroll:true});
    video.scrollIntoView({block:'nearest'});
  };
  const soften=box.querySelector('[data-soften]');
  if(!form)return;
  const level=form.elements.level1,thread=form.elements.cue1;
  const initial=[...thread.options].find(o=>o.defaultSelected)?.value;
  const panel=form.querySelector('[data-reel-fx]');
  const hint=document.createElement('p');
  hint.setAttribute('role','status');
  const restore=document.createElement('button');
  restore.type='button';
  restore.className='quiet';
  restore.hidden=true;
  restore.textContent='Restore 56%';
  restore.onclick=()=>soften.click();
  level.closest('fieldset').append(hint,restore);
  let preview=false;
  function clear(){
    preview=false;
    restore.hidden=true;
    hint.textContent='';
    soften.textContent='Try a softer thread';
  }
  thread.addEventListener('change',clear);
  level.addEventListener('input',clear);
  soften.hidden=false;
  soften.onclick=()=>{
    if(form.querySelector('[data-lock][disabled][name=quality]'))return;
    video.pause();
    panel.open=true;
    if(thread.value===initial&&level.value===(preview?'28':'56')){
      const undo=preview;
      level.value=undo?'56':'28';
      level.dispatchEvent(new Event('input',{bubbles:true}));
      preview=!undo;
      restore.hidden=undo;
      soften.textContent=undo?'Try a softer thread':'Undo softer thread';
      hint.textContent=undo?'Original level restored.':'Draft · 28% instead of 56%. Make a rehearsal MP4 to hear this change.';
    }else{
      clear();
      hint.textContent='Kept your sound choices. To try a softer rustle, choose Cotton and paper and set the level to 28%.';
    }
    const focus=level.disabled?thread:level;
    focus.focus({preventScroll:true});
    focus.scrollIntoView({block:'center'});
  };
}
wireLesson(form);
wireSoundComparison(lab);
filmControls(lab,'Could not confirm this rehearsal. Check approval, media pins, clip length and audio, and the local renderer. Your choices are still here.');
