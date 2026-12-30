import {readingSections,spanFor} from '../manuscript/reading-lines.mjs';
import {requestId} from '../studio-request.mjs';
import {screenplayLimits} from './format.mjs';

const desk=document.querySelector('[data-edition-script]');
const el=name=>desk.querySelector('[data-es-'+name+']');
const chapter=el('chapter'),source=el('source'),scenes=[],list=el('list'),status=el('status');
let parts,index=0,book,body,busy=false,attempt;
function selection(){
  const {start}=parts[index];
  const {selectionStart:a,selectionEnd:b}=source;
  const range=a===b?[0,source.value.length]:spanFor(source.value,a,b);
  if(range)return {chapter:Number(chapter.value),index,decision:book.dataset.decision,
    start:start+range[0],end:start+range[1]};
}
function check(){
  const pin=selection();
  const full=scenes.length>=screenplayLimits.scenes;
  const overlap=pin&&scenes.find(s=>s.decision===pin.decision&&s.start<pin.end&&pin.start<s.end);
  el('size').textContent=full?'Scene limit reached.':!pin?'Choose some words.':overlap?'Already in scene '+(scenes.indexOf(overlap)+1)+'.':
    (source.selectionStart===source.selectionEnd?'Whole passage':'Selection')+' · '+(pin.end-pin.start)+' characters';
  el('add').disabled=full||!pin||!!overlap;
}
function choose(n,start,end){
  index=n;
  const part=parts[index];
  source.value=body.slice(part.start,part.end);
  source.scrollTop=0;
  source.setSelectionRange(start??0,end??0);
  el('number').max=parts.length;
  el('number').value=n+1;
  el('count').textContent='of '+parts.length;
  el('back').disabled=n===0;
  el('next').disabled=n===parts.length-1;
  check();
}
let matches=[],term='',match=0;
function read(n=0){
  matches=[];term='';match=0;
  el('match').textContent='';
  book=el('text="'+chapter.value+'"');
  body=book.content.textContent;
  parts=readingSections(body).flat();
  choose(n);
}
chapter.onchange=()=>read();
el('find').onsubmit=event=>{
  event.preventDefault();
  const phrase=el('phrase').value.trim();
  if(!phrase)return;
  if(term!==phrase){
    matches=[];term=phrase;match=0;
    for(const [i,{start,end}] of parts.entries()){
      const text=body.slice(start,end);
      for(let at=text.indexOf(term);at!==-1;at=text.indexOf(term,at+1))
        matches.push({i,at});
    }
  }
  if(!matches.length){
    el('match').textContent='No exact match within a passage. Check case or shorten the selection.';
    return;
  }
  const {i,at}=matches[match];
  choose(i,at,at+term.length);
  source.focus();
  el('match').textContent='Match '+(match+1)+' of '+matches.length+' · Passage '+(i+1);
  match=(match+1)%matches.length;
};
el('number').onchange=()=>{
  const n=el('number').valueAsNumber;
  choose(Number.isInteger(n)&&n>=1&&n<=parts.length?n-1:index);
};
el('back').onclick=()=>choose(index-1);
el('next').onclick=()=>choose(index+1);
for(const event of ['select','selectionchange','pointerup','keyup'])source.addEventListener(event,check);
function button(title,action){
  const item=document.createElement('button');
  item.type='button';item.className='quiet';item.textContent=title;item.onclick=action;
  return item;
}
function arrange(){
  list.replaceChildren();
  el('empty').hidden=Boolean(scenes.length);
  el('total').textContent=scenes.length?'Scenes in book order · '+scenes.length:'Scenes in book order';
  el('save').disabled=!scenes.length;
  for(const [i,pin] of scenes.entries()){
    const row=document.createElement('li');
    const item=el('text="'+pin.chapter+'"');
    const line=document.createElement('p');
    line.dir='auto';line.textContent=item.content.textContent.slice(pin.start,pin.end);
    const label='Ch. '+(pin.chapter+1)+' · Passage '+(pin.index+1);
    const go=button(label,()=>{
      chapter.value=String(pin.chapter);
      read(pin.index);
      const start=parts[pin.index].start;
      source.focus();
      source.setSelectionRange(pin.start-start,pin.end-start);
      check();
    });
    go.setAttribute('aria-label','Review scene '+(i+1)+' · '+label);
    const remove=button('Remove',()=>{
      scenes.splice(i,1);
      arrange();
      (list.children[Math.min(i,scenes.length-1)]?.lastElementChild??chapter).focus();
      status.textContent='Removed scene '+(i+1)+'.';
    });
    remove.setAttribute('aria-label','Remove scene '+(i+1));
    row.append(go,line,remove);
    list.append(row);
  }
  check();
}
if(el('openings'))el('openings').onclick=()=>{
  if(scenes.length)return;
  for(const item of desk.querySelectorAll('[data-es-text]')){
    const {start,end}=readingSections(item.content.textContent)[0][0];
    scenes.push({key:requestId(),decision:item.dataset.decision,chapter:Number(item.dataset.esText),index:0,start,end});
  }
  arrange();
  list.querySelector('button').focus();
  status.textContent='Review the opening of each approved chapter before saving.';
};
el('add').onclick=()=>{
  check();
  if(el('add').disabled)return;
  const pin={...selection(),key:requestId()};
  scenes.push(pin);
  scenes.sort((a,b)=>a.chapter-b.chapter||a.start-b.start);
  arrange();
  status.textContent='Added scene '+(scenes.indexOf(pin)+1)+' in book order.';
};
window.addEventListener('beforeunload',event=>{
  if(scenes.length){event.preventDefault();event.returnValue=true;}
});
el('draft').onsubmit=async event=>{
  event.preventDefault();
  if(busy||!scenes.length)return;
  const plan={edition:desk.dataset.edition,title:el('title').value.trim(),headings:el('headings').checked,
    words:el('words').checked,scenes:scenes.map(({key,decision,start,end})=>({key,decision,start,end}))};
  if(!plan.title){el('title').focus();status.textContent='Give the script a title.';return;}
  const stamp=JSON.stringify(plan);
  if(!attempt||attempt.stamp!==stamp)attempt={id:attempt?requestId():desk.dataset.next,stamp};
  busy=desk.inert=true;
  status.textContent='Saving the selected scenes…';
  try{
    const response=await fetch(desk.dataset.save,{method:'POST',redirect:'error',headers:{accept:'application/json'},
      body:new URLSearchParams({intent:'edition',data:JSON.stringify({...plan,id:attempt.id})})});
    const answer=await response.json();
    if(!response.ok){status.textContent=answer.error||'Review the selected passages and try again.';return;}
    if(answer.path!==desk.dataset.save+'?script='+attempt.id)throw Error();
    scenes.length=0;
    location.assign(answer.path);
  }catch{
    status.textContent='Save unconfirmed. Keep this tab open and retry to check the same draft.';
  }finally{busy=desk.inert=false;}
};
read();
