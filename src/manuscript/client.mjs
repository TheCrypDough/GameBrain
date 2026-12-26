const desk=document.querySelector('[data-manuscript]');
const area=desk.querySelector('textarea[name=body], [data-body]');
const adapt=desk.querySelector('[data-adapt]');
const wordCount=desk.querySelector('[data-count]');
const limit=1100;
let dirty=false;
function count(){
  const words=area.value.match(/\S+/gu)?.length||0;
  wordCount.textContent=words.toLocaleString()+(words===1?' word':' words')+
    (area.readOnly?'':' · '+(area.maxLength-area.value.length).toLocaleString()+' characters left');
}
count();
area.addEventListener('input',count);
desk.addEventListener('input',()=>{dirty=true});
window.addEventListener('beforeunload',event=>{
  if(dirty){event.preventDefault();event.returnValue=true}
});

function selectPassage(form){
  const source=area.value;
  const paragraphs=Array.from(source.matchAll(/[^\n]+(?:\n(?![ \t]*\n)[^\n]+)*/gu)).filter(m=>m[0].trim());
  const index=form.querySelector('[data-index]'),excerpt=form.querySelector('[data-excerpt]');
  const status=form.querySelector('[data-selected]'),submit=form.querySelector('button[type=submit]');
  const prev=form.querySelector('[data-previous]'),next=form.querySelector('[data-next]');
  let cursor=0;
  function choose(start,end,manual){
    const raw=source.slice(start,end);
    if(!raw.trim()){
      excerpt.textContent='';
      status.textContent='Choose a passage with words in it.';
      submit.disabled=true;
      return;
    }
    start+=raw.length-raw.trimStart().length;
    end=start+raw.trim().length;
    cursor=Math.max(0,paragraphs.findLastIndex(m=>m.index<=start));
    const size=end-start,valid=size<=limit&&source.slice(start,end).isWellFormed();
    prev.disabled=cursor===0;
    next.disabled=cursor===paragraphs.length-1;
    index.textContent=(manual?'Selection':'Paragraph '+(cursor+1)+' of '+paragraphs.length);
    excerpt.textContent=source.slice(start,Math.min(start+limit,end))+(size>limit?'…':'');
    status.textContent=valid?size+' of 1,100 characters selected.':'Highlight a shorter passage in the chapter. Up to 1,100 characters.';
    form.elements.start.value=String(start);
    form.elements.end.value=String(end);
    submit.disabled=!valid;
  }
  function selectParagraph(i){
    const m=paragraphs[i];
    if(m)choose(m.index,m.index+m[0].length,false);
  }
  selectParagraph(0);
  area.addEventListener('select',()=>{
    if(area.selectionStart!==area.selectionEnd)choose(area.selectionStart,area.selectionEnd,true);
  });
  prev.addEventListener('click',()=>selectParagraph(cursor-1));
  next.addEventListener('click',()=>selectParagraph(cursor+1));
}
if(adapt)selectPassage(adapt);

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
    }
  });
}
