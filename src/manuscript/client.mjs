import {coachMoment} from '../workspace/guide-settings.mjs';
import {chooseReplacement} from './rework-client.mjs';
import {scenePanel} from './crew-client.mjs';
import {changeText,openText} from './file-client.mjs';
import {editDraftPair} from './draft-client.mjs';
const desk=document.querySelector('[data-manuscript]');
const area=desk.querySelector('textarea[name=body], [data-body]');
const adapt=desk.querySelector('[data-adapt]');
const wordCount=desk.querySelector('[data-count]');
coachMoment(desk,()=>{
  const count=text=>text.match(/\S+/gu)?.length||0;
  const selected=count(area.value.slice(area.selectionStart,area.selectionEnd));
  if(selected)return {role:'character-development-specialist',mark:'Selection · '+selected+(selected===1?' word':' words'),
    hint:'Read the selection aloud. Mark the word that reveals whose eyes we see through. The question includes only the word count.',
    question:'Give me a read-aloud test for character voice and point of view that I can run privately on my selection.'};
  const total=count(area.value);
  return {role:'prose-writer',mark:total?'Chapter · '+total+(total===1?' word':' words'):'Blank page',
    hint:total?'Pick a turning point. Read the sentence before it and the one after it. What can the character do now that they couldn’t do before?':
      'Give someone a small, urgent want. Write the first action they take when something stands in their way.',
    question:total?'Suggest a revision exercise for finding the strongest turn in my chapter without seeing the text.':
      'Teach me a five-minute exercise for turning a character’s immediate want into a first paragraph.'};
});
const range=/^#words-(\d{1,5})-(\d{1,5})$/u.exec(location.hash);
if(range&&area.hasAttribute('data-body')){
  const start=Number(range[1]),end=Number(range[2]);
  if(start<end&&end<=area.value.length&&area.value.slice(start,end).isWellFormed()){
    // A programmatic selection doesn't scroll inside a readonly textarea.
    // Measure the same wrapped lines without touching the saved source.
    const measure=area.cloneNode(false);
    measure.removeAttribute('data-body');
    measure.classList.add('ms-measure');
    measure.style.width=area.clientWidth+'px';
    measure.value=area.value.slice(0,start+1);
    area.after(measure);
    const y=measure.scrollHeight-parseFloat(getComputedStyle(measure).paddingBottom);
    measure.remove();
    area.focus({preventScroll:true});
    area.setSelectionRange(start,end);
    area.scrollTop=y-area.clientHeight/2;
    area.scrollIntoView({block:'center'});
  }
}
const read=desk.querySelector('[data-listen-draft]');
if(read){
  const link=read.href;
  function mark(){
    const {selectionStart:a,selectionEnd:b}=area;
    const active=a<b&&area.value.slice(a,b).trim();
    read.href=link+(active?'#words-'+a+'-'+b:'');
    read.textContent=active?'Hear selected words':'Hear this draft';
  }
  read.onclick=mark;
  for(const event of ['select','selectionchange','keyup','pointerup'])area.addEventListener(event,mark);
  mark();
}
const writers=desk.querySelector('[data-first-writers]');
if(writers){
  const url=new URL(writers.href);
  function selectText(){
    const start=area.selectionStart,end=area.selectionEnd;
    url.hash=start<end&&end-start<=1500&&area.value.slice(start,end).trim()?'words-'+start+'-'+end:'';
    writers.textContent=url.hash?'Ask about selected words':'Write with the team';
    writers.href=url.href;
  }
  for(const event of ['select','selectionchange','keyup','pointerup'])area.addEventListener(event,selectText);
  writers.onclick=selectText;
  selectText();
}
const pin=desk.querySelector('[data-ct-pin]');
if(pin){
  const link=pin.href;
  function mark(){
    const start=area.selectionStart,end=area.selectionEnd;
    const words=area.value.slice(start,end);
    pin.textContent=words.length>300?'Select up to 300 characters for continuity':words.trim()?'Keep selected words for continuity':'New continuity note';
    const to=new URL(link);
    if(words.trim()&&words.length<=300&&words.isWellFormed()){
      to.search=new URLSearchParams({from:pin.dataset.ctPin,start,end});
    }
    pin.href=to.href;
  }
  for(const event of ['select','selectionchange','keyup','pointerup'])area.addEventListener(event,mark);
  pin.onclick=event=>{
    mark();
    if(area.selectionEnd-area.selectionStart>300){event.preventDefault();area.focus();}
  };
  mark();
}
const limit=1100;
let dirty=false;
function count(){
  const words=area.value.match(/\S+/gu)?.length||0;
  wordCount.textContent=words.toLocaleString()+(words===1?' word':' words')+
    (area.readOnly?'':' · '+(area.maxLength-area.value.length).toLocaleString()+' characters left');
}
count();
area.addEventListener('input',count);
if(desk.hasAttribute('data-draft-desk'))editDraftPair(desk,area);
function markDirty(){
  dirty=true;
  for(const link of desk.querySelectorAll('a[data-format], a[data-source-impact]')){
    if(link.target)continue;
    link.target='_blank';
    link.rel='noopener';
    link.textContent+=' ↗';
    link.setAttribute('aria-label',link.textContent.slice(0,-2)+' · Opens in a new tab to keep your draft');
  }
}
const files=desk.querySelector('[data-file-desk]');
const refreshFile=files&&openText(files,area);
desk.addEventListener('input',event=>{if(!files?.contains(event.target))markDirty()});
window.addEventListener('beforeunload',event=>{
  if(dirty){event.preventDefault();event.returnValue=true}
});

function selectPassage(form){
  const source=area.value;
  const paragraphs=Array.from(source.matchAll(/[^\n]+(?:\n(?![ \t]*\n)[^\n]+)*/gu)).filter(m=>m[0].trim());
  const index=form.querySelector('[data-index]'),excerpt=form.querySelector('[data-excerpt]');
  const status=form.querySelector('[data-selected]'),submit=form.querySelector('button[type=submit]');
  const prev=form.querySelector('[data-previous]'),next=form.querySelector('[data-next]');
  const mine=form.querySelector('[data-preview-mine]');
  const film=form.querySelector('[data-reel-open]');
  const link=form.querySelector('a[data-format]');
  const progress=form.querySelector('[data-progress-link]');
  const crew=form.querySelector('#adapt-team');
  if(crew&&location.hash==='#adapt-team')crew.open=true;
  let cursor=0,valid=false,filling=false;
  const updateSubmit=()=>{
    submit.disabled=!valid||filling;
    if(mine)mine.disabled=submit.disabled;
    if(film)film.disabled=!film.onclick||submit.disabled;
    if(progress){
      progress.hidden=!valid;
      const pin=new URLSearchParams();
      if(valid)for(const name of ['decision','start','end'])pin.set(name,form.elements.namedItem(name).value);
      progress.search=pin.toString();
    }
    if(link){
      const query=new URLSearchParams({format:link.dataset.format});
      if(valid)for(const name of ['decision','start','end'])query.set(name,form.elements.namedItem(name).value);
      link.search=query.toString();
    }
  };
  form.addEventListener('submit',event=>{
    if(!filling)return;
    event.preventDefault();
    event.stopImmediatePropagation();
  });
  function choose(start,end,manual,exact=false){
    const raw=source.slice(start,end);
    if(!raw.trim()){
      form.elements.start.value=form.elements.end.value='';
      excerpt.textContent='';
      status.textContent='Choose a passage with words in it.';
      valid=false;
      updateSubmit();
      form.dispatchEvent(new Event('passagechange'));
      return;
    }
    if(!exact){
      start+=raw.length-raw.trimStart().length;
      end=start+raw.trim().length;
    }
    cursor=Math.max(0,paragraphs.findLastIndex(m=>m.index<=start));
    const size=end-start;
    valid=size<=limit&&source.slice(start,end).isWellFormed();
    prev.disabled=cursor===0;
    next.disabled=cursor===paragraphs.length-1;
    index.textContent=(manual?'Selection':'Paragraph '+(cursor+1)+' of '+paragraphs.length);
    excerpt.textContent=source.slice(start,Math.min(start+limit,end))+(size>limit?'…':'');
    status.textContent=valid?size+' of 1,100 characters selected.':'Highlight a shorter passage in the chapter. Up to 1,100 characters.';
    form.elements.start.value=String(start);
    form.elements.end.value=String(end);
    updateSubmit();
    form.dispatchEvent(new Event('passagechange'));
  }
  function selectParagraph(i){
    const m=paragraphs[i];
    if(m)choose(m.index,m.index+m[0].length,false);
  }
  if(form.querySelector('[data-rework]'))chooseReplacement(form,source,choose);
  else if(form.elements.end.value)choose(Number(form.elements.start.value),Number(form.elements.end.value),true);
  else selectParagraph(0);
  if(mine){
    const screen=preparePreview(form);
    mine.onclick=()=>{if(form.reportValidity())screen(mine)};
    scenePanel(form,choose,markDirty,active=>{filling=active;updateSubmit()},screen);
  }
  if(film){
    import('./film-client.mjs').then(({prepareFilm})=>{
      const screen=prepareFilm(form,film);
      updateSubmit();
      scenePanel(form,choose,markDirty,active=>{filling=active;updateSubmit()},screen);
    }).catch(()=>{
      film.hidden=true;
      const panel=form.querySelector('[data-crew]');
      if(panel)panel.hidden=true;
      form.querySelector('[data-film-total]').textContent='Preview unavailable. Your directions can still be saved.';
    });
  }
  area.addEventListener('select',()=>{
    if(area.selectionStart!==area.selectionEnd)choose(area.selectionStart,area.selectionEnd,true);
  });
  prev.addEventListener('click',()=>selectParagraph(cursor-1));
  next.addEventListener('click',()=>selectParagraph(form.elements.start.value?cursor+1:0));
}
function preparePreview(form){
  const dialog=document.querySelector('[data-preview]');
  const status=dialog.querySelector('[data-preview-status]');
  const ready=dialog.querySelector('[data-preview-ready]');
  let back,last,playback;
  // The native close event is queued. Restore focus in the same operation
  // so an old event cannot stop a new rehearsal or steal the next edit.
  function dismiss(){
    last=null;
    playback?.stop();
    dialog.close();
    back?.focus();
    back=null;
  }
  dialog.querySelector('[data-dismiss]').onclick=dismiss;
  dialog.oncancel=event=>{event.preventDefault();dismiss()};
  const edit=(key,copy)=>{
    back=copy?null:form.elements.namedItem(key);
    dismiss();
    if(copy)copy();
  };
  return async (trigger,crew)=>{
    if(dialog.open)return;
    const generation=last={};
    back=trigger;
    ready.hidden=true;
    status.textContent='Preparing your scene…';
    dialog.querySelector('h2').textContent='Scene preview';
    dialog.showModal();
    try{
      const {preview}=await import('./preview.mjs');
      if(last!==generation||!dialog.open)return;
      playback??=preview(dialog,edit);
      const problem=playback.show(form,crew);
      status.textContent=problem;
      ready.hidden=!!problem;
    }catch{
      status.textContent='The preview could not open. Your writing is still here. Check your connection and try again.';
    }
  };
}
if(adapt)selectPassage(adapt);

const ideas=desk.querySelector('[data-ideas]');
if(ideas){
  const select=ideas.querySelector('[data-experiments]'),quote=ideas.querySelector('[data-line-source]');
  const append=ideas.querySelector('[data-append]'),undo=ideas.querySelector('[data-undo]');
  const status=ideas.querySelector('[data-insert-status]');
  let last;
  function show(){
    const item=select.selectedOptions[0].dataset;
    quote.textContent=item.words;
    ideas.querySelector('[data-line-check]').textContent=item.check;
  }
  select.addEventListener('change',show);
  const selected=/^#experiment-([01])$/u.exec(location.hash);
  if(selected){
    select.selectedIndex=Number(selected[1]);
    ideas.open=true;
    select.focus();
  }
  show();
  append.hidden=false;
  area.addEventListener('input',()=>{last=undefined;undo.hidden=true;status.textContent=''});
  append.onclick=()=>{
    const before=area.value,line=quote.textContent;
    const after=before+(!before||before.endsWith('\n\n')?'':before.endsWith('\n')?'\n':'\n\n')+line;
    if(before===line||before.endsWith('\n'+line)){
      status.textContent='This line is already at the end of the chapter.';
    }else if(after.length>area.maxLength){
      status.textContent='This line would exceed the chapter limit. Your text is unchanged.';
    }else{
      changeText(area,after);
      last={before,after};
      undo.hidden=false;
      status.textContent='Added at the end of your draft. Edit or undo before saving.';
    }
  };
  undo.onclick=()=>{
    if(last?.after!==area.value)return;
    changeText(area,last.before);
    status.textContent='Undid the last addition.';
    append.focus();
  };
}

// A conflict must not replace an unsaved chapter or a half-written adaptation.
for(const form of desk.querySelectorAll('form')){
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(desk.hasAttribute('aria-busy'))return;
    const status=form.querySelector('[role=status]');
    if(form.matches('.ms-decision')&&dirty&&!window.confirm('Change approval and leave the unsaved scene?'))return;
    const payload=new URLSearchParams(new FormData(form));
    const controls=Array.from(desk.querySelectorAll('input,textarea,select,button')).filter(el=>!el.disabled);
    desk.setAttribute('aria-busy','true');
    status.textContent='Saving…';
    for(const el of controls)el.disabled=true;
    try{
      const result=await fetch(form.getAttribute('action'),{method:'POST',body:payload,headers:{Accept:'application/json'},redirect:'error'});
      if(!result.ok){
        const reason=result.status===409?'A newer version or approval needs your attention. Open the project in a new tab to compare.':
          result.status===401?'Sign in again in a new tab.':
          (await result.json()).error;
        status.textContent=(reason||'Check the fields and try again.')+' Your entries are still here.';
        return;
      }
      const {location:target}=await result.json();
      dirty=false;
      // A chapter approval changes the page even when only the fragment changes.
      if(new URL(target,location.href).pathname===location.pathname){
        history.replaceState(null,'',target);
        location.reload();
      }else location.assign(target);
    }catch{
      status.textContent='Could not confirm the save. Your entries are still here. Try again when connected.';
    }finally{
      desk.removeAttribute('aria-busy');
      for(const el of controls)el.disabled=false;
      refreshFile?.();
    }
  });
}
