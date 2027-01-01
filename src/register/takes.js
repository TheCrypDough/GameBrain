const page=document.querySelector('[data-take-log]');
const pick=s=>page.querySelector(s);
const choose=pick('[data-choose-shot]');
if(choose)choose.onsubmit=ev=>{
  ev.preventDefault();
  location.assign(choose.elements.shot.value);
};

const search=pick('[data-tk-search]'),filter=pick('[data-tk-filter]');
if(search){
  const clean=s=>s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'');
  const entries=Array.from(page.querySelectorAll('[data-tk-find]'),
    el=>({el,groups:el.dataset.tkGroup.split(' '),text:clean(el.dataset.tkFind)}));
  search.oninput=filter.onchange=()=>{
    const terms=clean(search.value).split(/\s+/u).filter(Boolean);
    let count=0;
    for(const {el,groups,text} of entries){
      el.hidden=Boolean(filter.value&&!groups.includes(filter.value))||!terms.every(w=>text.includes(w));
      if(!el.hidden)count++;
    }
    pick('[data-total]').textContent=count?count+' of '+entries.length+' shown':'No matching takes';
  };
  window.addEventListener('pageshow',search.oninput);
}

const form=pick('[data-tk-save]');
if(form){
  const {file,start,end}=form.elements;
  const out=form.querySelector('output'),measure=pick('[data-measure]');
  let changes=0;
  form.oninput=()=>{changes++;out.textContent=''};
  file.onchange=()=>{start.value=0;end.value='';changes++};
  measure.onclick=async()=>{
    if(!file.value){file.reportValidity();return}
    const before=changes;
    out.textContent='Reading the picture length…';measure.disabled=true;
    try{
      const r=await fetch(measure.dataset.measure,{method:'POST',redirect:'error',body:new URLSearchParams({id:file.value}),
        headers:{Accept:'application/json'}});
      const data=await r.json();
      if(before!==changes)return;
      if(!r.ok||!Number.isInteger(data.duration))throw new Error();
      start.value=0;end.value=data.duration/1000;
      out.textContent='Whole picture · '+end.value+' seconds'+(data.fps?' at '+data.fps+' fps':'');
    }catch{if(before===changes)out.textContent='Check the pin and local ffprobe, or enter the out point yourself.'}
    finally{measure.disabled=false}
  };
}
for(const note of page.querySelectorAll('[data-note] form')){
  const {decision,note:text}=note.elements;
  decision.onchange=()=>{text.required=decision.value==='fix'};
  decision.onchange();
}
const player=pick('[data-play]');
if(player)startPlayer();

function startPlayer(){
  const scrub=pick('[data-scrub]'),clock=pick('[data-clock]'),status=pick('[data-monitor-status]');
  const cards=new Map(Array.from(page.querySelectorAll('[data-take]'),el=>[el.dataset.take,el]));
  const sides=Array.from(page.querySelectorAll('[data-side]'),section=>({
    section,select:section.querySelector('select'),movie:section.querySelector('video'),
    listen:section.querySelector('[data-listen]'),jump:section.querySelector('[data-review-link]')
  }));
  const active=()=>sides.filter(s=>s.enabled);
  let running=false,tick=0,session=0;
  function read(ms){
    const value=Math.min(+scrub.max,Math.max(0,Math.round(ms)));
    scrub.value=value;
    clock.textContent=(value/1000).toFixed(3)+' s';
  }
  function seek(ms){
    read(ms);
    for(const side of active()){
      if(side.movie.readyState)side.movie.currentTime=(side.start+Number(scrub.value))/1000;
    }
  }
  function stop(){
    session++;running=false;cancelAnimationFrame(tick);
    for(const {movie} of sides)movie.pause();
    player.textContent=active().length===2?'Play both':'Play take';
  }
  function loop(){
    if(!running)return;
    const [main,other]=active();
    const ms=main.movie.currentTime*1000-main.start;
    if(ms>+scrub.max||active().some(s=>s.movie.ended)){
      stop();seek(+scrub.max);return;
    }
    read(ms);
    if(other&&!other.movie.seeking&&Math.abs(other.movie.currentTime*1000-other.start-ms)>95)
      other.movie.currentTime=(other.start+Math.max(0,ms))/1000;
    tick=requestAnimationFrame(loop);
  }
  function setAudio(selection){
    for(const s of sides){
      const audible=s===selection&&s.enabled;
      s.movie.muted=!audible;
      s.listen.setAttribute('aria-pressed',String(audible));
    }
  }
  for(const side of sides){
    const {movie,select,listen}=side;
    movie.onloadedmetadata=()=>{if(side.enabled)movie.currentTime=(side.start+Number(scrub.value))/1000};
    movie.onerror=()=>{
      if(side.enabled){stop();status.textContent='This browser could not preview this file. Check the original in Library.'}
    };
    movie.onended=()=>{if(running){stop();seek(+scrub.max)}};
    listen.onclick=()=>setAudio(movie.muted?side:null);
    select.onchange=()=>{
      const other=sides.find(s=>s!==side);
      if(other&&other.select.value===select.value)other.select.value=side.id;
      refresh();
    };
  }
  function refresh(){
    stop();setAudio(null);
    for(const s of sides){
      const {select,movie,section}=s;
      s.id=select.value;s.enabled=!!s.id;
      section.dataset.empty=String(!s.enabled);
      if(!s.enabled){movie.removeAttribute('src');movie.load();continue}
      const card=cards.get(s.id),data=card.dataset;
      s.start=Number(data.in);s.end=Number(data.out);
      if(movie.getAttribute('src')!==data.file)movie.src=data.file;
      s.jump.href='#'+card.id;
      section.querySelector('[data-detail]').textContent=data.code+' · '+card.querySelector('[data-delta]').textContent;
    }
    page.querySelector('.tk-monitors .tk-grid').dataset.sides=active().length;
    const duration=Math.min(...active().map(s=>s.end-s.start));
    scrub.max=duration-1;
    status.textContent=active().length===2?'Aligned at each in point. Stops at the shorter trim. Set B to Solo A to see all of A.':
      'Time starts at the in point. The out point is excluded.';
    stop();seek(0);
  }
  function chooseCard(id,ms){
    const [a,b]=sides;
    if(b&&b.select.value===id)b.select.value=a.select.value;
    a.select.value=id;
    if(b&&ms!==undefined)b.select.value='';
    refresh();seek(ms??0);
  }
  for(const [id,card] of cards){
    const show=card.querySelector('[data-show]'),mark=card.querySelector('[data-mark]');
    if(!show)continue;
    show.onclick=()=>chooseCard(id);
    for(const jump of card.querySelectorAll('[data-jump]'))jump.onclick=()=>{chooseCard(id,Number(jump.dataset.jump));location.hash='compare';player.focus({preventScroll:true})};
    mark.onclick=()=>{
      stop();
      const note=mark.form;
      const side=active().find(s=>s.id===id);
      if(!side){
        note.querySelector('output').textContent='Choose Watch on this take first.';
        return;
      }
      note.elements.mark.value=Number(scrub.value)/1000;
      note.querySelector('output').textContent='Marked at '+clock.textContent+'. Save the decision to keep this note.';
    };
  }
  player.onclick=async()=>{
    if(running){stop();return}
    if(+scrub.value>=+scrub.max)seek(0);
    if(active().some(s=>s.movie.error)){status.textContent='Check the source video in Library.';return}
    const key=++session;
    running=true;player.textContent='Pause';
    try{
      for(const s of active()){
        if(s.movie.readyState)s.movie.currentTime=(s.start+Number(scrub.value))/1000;
      }
      await Promise.all(active().map(s=>s.movie.play()));
      if(key===session)loop();
    }catch{
      if(key===session){stop();status.textContent='Playback stopped. Check the clips and try again.'}
    }
  };
  pick('[data-rewind]').onclick=()=>{stop();seek(0)};
  for(const button of page.querySelectorAll('[data-shift]'))
    button.onclick=()=>{stop();seek(+scrub.value+Number(button.dataset.shift))};
  scrub.oninput=()=>{stop();seek(+scrub.value)};
  window.addEventListener('pagehide',stop);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  refresh();
  function showDecision(){
    if(!location.hash.startsWith('#decision-'))return;
    const note=document.getElementById(location.hash.slice(1));
    if(!note?.classList.contains('tk-saved'))return;
    const history=note.closest('details');
    if(history)history.open=true;
    const card=note.closest('[data-take]'),mark=note.querySelector('[data-jump]');
    if(card.dataset.file)chooseCard(card.dataset.take,mark?Number(mark.dataset.jump):undefined);
    note.scrollIntoView({block:'center'});
  }
  showDecision();
  window.addEventListener('hashchange',showDecision);
}
