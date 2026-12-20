import {caption,firstOutput,formats,guideFor,keys,maxOutputs,mediaFor,suggestOutputs} from './plan.mjs';

const form=document.querySelector('[data-planner]');
function center(list){
  if(!list||list.scrollWidth<=list.clientWidth)return;
  const current=list.querySelector('[aria-current]');
  if(current)list.scrollLeft+=current.getBoundingClientRect().left-list.getBoundingClientRect().left+(current.offsetWidth-list.clientWidth)/2;
}
if(form)edit(form);
else center(document.querySelector('.pp-lineup'));
const report=document.querySelector('[data-observe] form');
if(report){
  const refresh=()=>{
    const outside=report.elements.proof.value==='external';
    report.querySelector('[data-label]').hidden=!outside;
    report.elements.label.required=outside;
    if(!outside)report.elements.label.value='';
    report.elements.next.required=report.elements.result.value!=='pass';
  };
  report.addEventListener('change',refresh);
  refresh();
}

function edit(form){
  const one=s=>form.querySelector(s),initial=JSON.parse(form.dataset.initial);
  const names=JSON.parse(form.dataset.names),linked=JSON.parse(form.dataset.linked);
  const data=structuredClone(initial),rows=data.outputs;
  const fields=Object.fromEntries(['kind',...keys].map(key=>[key,one('[data-field="'+key+'"]')]));
  const vision=one('#pp-vision'),lineup=one('[data-lineup]'),heading=one('[data-ordinal]');
  const alert=one('[data-message]'),save=one('[data-save]'),intent=one('[data-intent]');
  const say=text=>{alert.textContent=text};
  const limit=()=>{if(rows.length<maxOutputs)return false;say('This plan has room for '+maxOutputs+' pieces.');return true};
  let active=0,waiting=false;
  vision.value=data.vision;
  const index=n=>String(n+1).padStart(2,'0');
  function display(){
    const item=rows[active],guide=guideFor(item);
    one('[data-first]').textContent=guide.first;
    one('[data-people]').textContent=guide.crew.map(id=>names[id]).join(' → ');
    fields.test.placeholder=guide.checks[0];
    const button=lineup.children[active];
    button.querySelector('b').textContent=item.name||'Untitled';
    button.querySelector('small').textContent=caption(item);
  }
  function show(next,focus=true){
    active=next;
    const item=rows[active];
    one('[data-count]').textContent='('+rows.length+')';
    heading.textContent='Piece '+index(active);
    one('[data-before]').disabled=!active;
    one('[data-after]').disabled=active===rows.length-1;
    one('[data-remove]').disabled=rows.length===1;
    for(const [key,input] of Object.entries(fields))input.value=item[key];
    for(const option of fields.kind.options)
      option.disabled=linked.includes(item.source)&&mediaFor(option.value)!==mediaFor(item.kind);
    intent.open=['feeling','action','feedback','rule','test'].some(k=>item[k]);
    lineup.replaceChildren(...rows.map((r,i)=>{
      const button=document.createElement('button');
      button.type='button';
      if(i===active)button.setAttribute('aria-current','true');
      const num=document.createElement('span'),text=document.createElement('span');
      const title=document.createElement('b'),small=document.createElement('small');
      num.textContent=index(i);
      title.textContent=r.name||'Untitled';
      small.textContent=caption(r);
      text.append(title,small);
      button.append(num,text);
      button.onclick=()=>show(i);
      return button;
    }));
    display();
    center(lineup);
    if(focus)heading.focus();
    say('');
  }
  for(const [key,input] of Object.entries(fields)){
    input.addEventListener('input',()=>{
      const item=rows[active];
      if(key==='kind'&&item.name===formats[item.kind])item.name=fields.name.value=formats[input.value];
      item[key]=input.value;
      display();
      say('');
    });
  }
  function move(delta){
    const next=active+delta;
    rows.splice(next,0,rows.splice(active,1)[0]);
    show(next);
  }
  one('[data-before]').onclick=()=>move(-1);
  one('[data-after]').onclick=()=>move(1);
  one('[data-remove]').onclick=()=>{
    if(rows.length<=1||!confirm('Remove this piece from the draft? Saved versions and linked projects stay available.'))return;
    rows.splice(active,1);
    show(Math.min(active,rows.length-1));
  };
  one('[data-copy]').onclick=()=>{
    if(limit())return;
    rows.splice(active+1,0,{...rows[active],source:null});
    show(active+1);
    fields.name.select();
  };
  one('[data-add]').onclick=()=>{
    if(limit())return;
    rows.push(firstOutput(one('[data-kind]').value));
    show(rows.length-1);
    fields.name.select();
  };
  one('[data-suggest]').onclick=()=>{
    if(!vision.reportValidity())return;
    const candidates=suggestOutputs(vision.value,form.dataset.media).filter(r=>!rows.some(o=>o.kind===r.kind));
    const added=candidates.slice(0,maxOutputs-rows.length);
    if(!added.length){if(!limit())say('No new formats found. Choose Add a piece for any other format.');return}
    const start=rows.length;
    rows.push(...added);
    show(start);
    say('Added '+added.map(a=>a.name).join(', ')+'. Your existing pieces are unchanged.');
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if(waiting||!vision.reportValidity())return;
    const invalid=rows.findIndex(row=>!row.name.trim());
    if(invalid>=0){show(invalid);fields.name.focus();say('Give this piece a working title.');return}
    data.vision=vision.value;
    waiting=true;
    const controls=[...form.querySelectorAll('input,textarea,button,select')].filter(el=>!el.disabled);
    for(const el of controls)el.disabled=true;
    const body=new URLSearchParams({data:JSON.stringify(data),focus:String(active)});
    save.textContent='Saving…';
    try{
      const result=await fetch(form.action,{method:'POST',body,redirect:'error'});
      if(!result.ok){
        say(result.status===409?'A newer version is available. Open the project in another tab before reconciling your draft.':
          'Check your titles and idea. If your session expired, sign in again in another tab.');
      }else{
        const {url}=await result.json();
        location.assign(url);
        return;
      }
    }catch{say('Could not confirm this save. Check your connection and retry, or reopen the project in a new tab.')}
    waiting=false;
    for(const el of controls)el.disabled=false;
    save.textContent='Try saving again';
  };
  show(Number(form.dataset.focus),false);
  form.inert=false;
}
