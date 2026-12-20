// Compare one live build at a time. Replacing the iframe stops its audio,
// transient input and render loop. The two versions never share a document.
const stage=document.querySelector('.rr-stage');
if(stage){
  const title=stage.querySelector('[aria-live]');
  const mount=stage.querySelector('[data-rr-screen]');
  const stop=stage.querySelector('[data-rr-stop]');
  const switches=[...stage.querySelectorAll('button[data-rr-side]')];
  function select(button){
    mount.replaceChildren();
    for(const option of switches)option.setAttribute('aria-pressed',String(option===button));
    stop.disabled=!button;
    if(!button){
      title.textContent='Preview stopped. Your review is still here.';
      return;
    }
    const name=button.dataset.rrSide;
    const frame=button.querySelector('template').content.firstElementChild.cloneNode(true);
    title.textContent=name+' · '+button.dataset.rrLabel;
    mount.append(frame);
  }
  for(const control of switches)control.addEventListener('click',()=>select(control));
  stop.addEventListener('click',()=>{
    const current=switches.find(s=>s.getAttribute('aria-pressed')==='true');
    select();
    current?.focus();
  });
  stage.hidden=false;
}

const bar=document.querySelector('.rr-match');
if(bar){
  const pair=[...document.querySelectorAll('.rr-versions video')];
  const note=bar.querySelector('p');
  if(pair.length===2){
    pair.forEach((video,i)=>video.addEventListener('play',()=>pair[1-i].pause()));
    for (const button of bar.querySelectorAll('button'))button.addEventListener('click',()=>{
      pair.forEach(v=>v.pause());
      const source=Number(button.dataset.rrTime);
      const from=pair[source],to=pair[1-source];
      if(!pair.every(v=>v.readyState&&Number.isFinite(v.duration))) {
        note.textContent='Wait for both videos to load their durations.';
      }else if(from.currentTime>=to.duration){
        note.textContent='The other video ends before this moment. Try an earlier time.';
      }else{
        to.currentTime=from.currentTime;
        note.textContent='Both paused at '+from.currentTime.toFixed(3)+' seconds. Check the action as well as the clock.';
      }
    });
    bar.hidden=false;
  }
}
