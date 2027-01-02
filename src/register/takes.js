import {inspect,alignControls,pairLinks} from './inspect.js';
import {playTake} from './play-take.js';
import {takeReplies} from './take-replies.js';
import {motionStrip} from './strip.mjs';

const page=document.querySelector('[data-take-log]');
const pick=s=>page.querySelector(s);
if(page.querySelector('[data-responses]'))takeReplies(page);
const choose=pick('[data-choose-shot]');
const find=pick('[data-shot-find]');
if(find){
  const items=choose.elements.shot;
  const groups=Array.from(items.children,group=>({group,rows:Array.from(group.children,option=>{
    const label=(group.dataset.title+' '+option.dataset.title).toLowerCase();
    // A scene numbered 17 is different from production code S17 or 17 takes.
    return {option,label,tokens:label.split(/[^\p{L}\p{N}]+/u)};
  })}));
  find.oninput=()=>{
    const selected=items.value;
    const words=find.value.toLowerCase().trim().split(/\s+/u);
    const matches=[];
    for(const {group,rows} of groups){
      const options=rows.filter(row=>words.every(w=>/^\d+$/u.test(w)?row.tokens.includes(w):row.label.includes(w))).map(row=>row.option);
      if(options.length){
        group.replaceChildren(...options);
        matches.push(group);
      }
    }
    items.replaceChildren(...matches);
    items.value=selected;
    if(items.selectedIndex<0&&items.length)items.selectedIndex=0;
    items.disabled=choose.querySelector('button').disabled=!items.length;
    choose.querySelector('output').textContent=items.length?items.length+(items.length===1?' shot':' shots'):'No matching shots';
  };
  find.oninput();
}
if(choose)choose.onsubmit=ev=>{
  ev.preventDefault();
  if(!choose.elements.shot.value)return;
  location.assign(choose.elements.shot.value+(choose.dataset.next||''));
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
  function expand(){if(location.hash==='#log')form.closest('details').open=true}
  expand();window.addEventListener('hashchange',expand);
  const {file,start,end}=form.elements;
  const out=form.querySelector('output'),measure=pick('[data-measure]');
  let changes=0;
  const cue=pick('[data-tk-cue]');
  function markStatus(){
    if(!cue)return;
    cue.hidden=cue.dataset.clip!==file.value;
    const ms=Number(cue.dataset.time);
    const inside=ms>=Math.round(start.valueAsNumber*1000)&&ms<Math.round(end.valueAsNumber*1000);
    cue.querySelector('[data-tk-within]').textContent=inside?
      'Suggested review time · '+(ms-Math.round(start.valueAsNumber*1000))/1000+' s into this take.':
      'Outside the trim. This moment will stay out of the review.';
  }
  markStatus();
  form.oninput=()=>{changes++;out.textContent='';markStatus()};
  file.onchange=()=>{start.value=0;end.value='';changes++;markStatus()};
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
      start.value=0;end.value=data.duration/1000;markStatus();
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
else if(pick('[data-pair-status]')&&/^#(?:watch-|pair\/)/u.test(location.hash)){
  pick('[data-pair-status]').textContent='Preview unavailable. Check the original files and this project’s pins.';
}

function startPlayer(){
  const scrub=pick('[data-scrub]'),clock=pick('[data-clock]'),status=pick('[data-monitor-status]');
  const cards=new Map(Array.from(page.querySelectorAll('[data-take]'),el=>[el.dataset.take,el]));
  const sides=Array.from(page.querySelectorAll('[data-side]'),section=>({
    section,select:section.querySelector('select'),movie:section.querySelector('video'),
    listen:section.querySelector('[data-listen]'),jump:section.querySelector('[data-review-link]')
  }));
  const active=()=>sides.filter(s=>s.enabled);
  let running=false,tick=0,session=0;
  // The scrubber spans the overlap. Each mark is relative to its own
  // trim, independent of the temporary playback alignment.
  const position=s=>s.offset+Number(scrub.value);
  const origin=s=>s.start+s.offset;
  const look=inspect(page);
  function prepare(id,time,note){
    const review=cards.get(id).querySelector('[data-note]'),form=review.querySelector('form');
    const field=form.elements.note,mark=form.elements.mark,undo=form.querySelector('[data-undo-scan]');
    const out=form.querySelector('output');
    const text=field.value.includes(note)?field.value:[field.value,note].filter(Boolean).join('\n');
    stop();
    review.open=true;
    if(text.length>field.maxLength){
      out.textContent='The draft would exceed '+field.maxLength+' characters. Shorten the note first. Nothing changed.';
    }else{
      const previous=field.value,when=mark.value;
      field.value=text;
      mark.value=time/1000;
      if(previous!==field.value||when!==mark.value){
        undo.hidden=false;
        undo.onclick=()=>{
          field.value=previous;mark.value=when;
          undo.hidden=true;
          out.textContent='Draft removed. Your earlier note and time are back.';
          field.focus({preventScroll:true});
        };
      }
      out.textContent='Draft added. Check the time and note before saving.';
    }
    field.focus({preventScroll:true});
    review.scrollIntoView({block:'center'});
  }
  if(pick('[data-take-trial]'))playTake(page,stop);
  const resetStrip=motionStrip(page,scrub,active,{stop,seek,prepare});
  const sync=alignControls(page,sides,cards,{stop,align,position});
  function align(a,b){
    stop();resetStrip();
    const common=Math.min(a,b);
    for(const [i,s] of sides.entries())s.offset=(i?b:a)-common;
    const length=Math.min(...active().map(s=>s.end-origin(s)));
    scrub.max=length-1;
    seek(common);
    status.textContent=a!==b?'Matched actions. Each clock shows time into its own trim.':
      active().length===2?'Aligned at each in point. Stops at the shorter trim. Set B to Solo A to see all of A.':
      'Time starts at the in point. The out point is excluded.';
  }
  function read(ms){
    const value=Math.min(+scrub.max,Math.max(0,Math.round(ms)));
    scrub.value=value;
    const two=active().some(s=>s.offset);
    clock.toggleAttribute('data-both',two);
    clock.textContent=two?
      active().map((s,i)=>(i?'B ':'A ')+(position(s)/1000).toFixed(3)+' s').join(' · '):
      (value/1000).toFixed(3)+' s';
  }
  function seek(ms){
    read(ms);
    for(const side of active()){
      if(side.movie.readyState)side.movie.currentTime=(side.start+position(side))/1000;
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
    const ms=main.movie.currentTime*1000-origin(main);
    if(ms>+scrub.max||active().some(s=>s.movie.ended)){
      stop();seek(+scrub.max);return;
    }
    read(ms);
    if(other&&!other.movie.seeking&&Math.abs(other.movie.currentTime*1000-origin(other)-ms)>95)
      other.movie.currentTime=(origin(other)+Math.max(0,ms))/1000;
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
    movie.onloadedmetadata=()=>{if(side.enabled)movie.currentTime=(side.start+position(side))/1000};
    movie.onerror=()=>{
      if(side.enabled){stop();status.textContent='This browser could not preview this file. Check the original in Library.'}
    };
    movie.onended=()=>{if(running){stop();seek(+scrub.max)}};
    listen.onclick=()=>setAudio(movie.muted?side:null);
    select.onchange=()=>{
      const other=sides.find(s=>s!==side);
      if(other&&other.select.value===select.value){
        if(!side.id){select.value='';return}
        other.select.value=side.id;
      }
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
    const paired=active().length===2;
    look.reset(paired);sync(paired);
    align(0,0);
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
    const clearSuggestion=()=>{
      mark.form.querySelector('[data-undo-scan]').hidden=true;
      mark.form.querySelector('output').textContent='';
    };
    mark.form.elements.mark.addEventListener('input',clearSuggestion);
    mark.form.elements.note.addEventListener('input',clearSuggestion);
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
      clearSuggestion();
      note.elements.mark.value=position(side)/1000;
      note.querySelector('output').textContent='Marked at '+note.elements.mark.value+' s. Save the decision to keep this note.';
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
        if(s.movie.readyState)s.movie.currentTime=(s.start+position(s))/1000;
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
  pairLinks(page,cards,sides,{stop,position,refresh,align,look});
  function showDecision(){
    if(location.hash.startsWith('#watch-')){
      const id=location.hash.slice(7);
      if(cards.get(id)?.dataset.file)chooseCard(id,0);
      else status.textContent='This take is unavailable. Check the original project pin.';
      pick('#compare').scrollIntoView({block:'start'});
      return;
    }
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
