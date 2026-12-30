import {caption,firstOutput,formats,guideFor,keys,maxOutputs,mediaFor,suggestOutputs} from './plan.mjs';

const form=document.querySelector('[data-planner]');
function center(list){
  if(!list||list.scrollWidth<=list.clientWidth)return;
  const current=list.querySelector('[aria-current]');
  if(current)list.scrollLeft+=current.getBoundingClientRect().left-list.getBoundingClientRect().left+(current.offsetWidth-list.clientWidth)/2;
}
const ask=document.querySelector('[data-try-form]');
if(ask){
  const update=()=>{
    const {roles,question,trial}=ask.elements.trySetting.selectedOptions[0].dataset;
    ask.querySelector('[data-choice-ask]').href=question;
    ask.querySelector('[data-try-preview]').href=trial;
    ask.querySelector('[data-choice-roles]').textContent=roles;
  };
  ask.elements.trySetting.onchange=update;
  window.addEventListener('pageshow',update);
  update();
}
const screens=document.querySelector('[data-views]');
if(screens)import('./view-pair.js').then(({showPair})=>showPair(screens)).catch(()=>{
  screens.querySelector('[data-view-status]').textContent='Open each editor to see these versions. The comparison controls could not load.';
});
if(form)edit(form);
else center(document.querySelector('.pp-lineup'));
const report=document.querySelector('[data-observe] form');
if(report){
  const refresh=()=>{
    const outside=report.elements.proof.value==='external';
    report.querySelector('[data-label]').hidden=!outside;
    const link=report.querySelector('[data-proof-link]'),path=report.elements.proof.selectedOptions[0]?.dataset.open;
    link.hidden=!path;
    if(path)link.href=path;
    else link.removeAttribute('href');
    report.elements.label.required=outside;
    if(!outside)report.elements.label.value='';
    report.elements.next.required=report.elements.result.value!=='pass';
  };
  report.addEventListener('change',refresh);
  const desk=document.querySelector('[data-steps]');
  if(desk)milestones(desk,report);
  refresh();
}

// The private plan stays loaded so the creator can look at a different
// milestone while writing up a test. Never retarget a partly written report.
function milestones(desk,report){
  const links=[...desk.querySelectorAll('[data-step]')];
  const form=report.closest('[data-observe]'),stage=report.elements.stage;
  const status=report.querySelector('[data-draft-status]');
  const current=()=>links.find(a=>a.hash===location.hash);
  function open(link,focus){
    for(const a of links){
      const pane=document.getElementById(a.hash.slice(1));
      pane.hidden=a!==link;
      if(a===link)a.setAttribute('aria-current','step');
      else a.removeAttribute('aria-current');
    }
    if(focus){
      const pane=document.getElementById(link.hash.slice(1));
      pane.focus({preventScroll:true});
      desk.scrollIntoView({block:'start'});
    }
  }
  const initial=current();
  open(initial??links.find(a=>a.dataset.step===desk.dataset.steps),!!initial);
  window.addEventListener('hashchange',()=>{
    if(current())open(current(),true);
  });
  for(const a of links)a.addEventListener('click',event=>{
    if(current()===a&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
      event.preventDefault();
      open(a,true);
    }
  });
  const pair=document.querySelector('.pp-pair');
  for(const control of [pair,ask])if(control)
    control.addEventListener('submit',()=>{control.target=hasDraft()?'_blank':'_self'});
  const comparison=document.getElementById('compare-saves');
  comparison?.addEventListener('click',event=>{
    const link=event.target.closest('a');
    if(!link||link.getAttribute('href').startsWith('#')||link.target==='_blank'&&!link.hasAttribute('data-draft-window'))return;
    if(hasDraft()){
      link.target='_blank';link.rel='noopener';link.setAttribute('data-draft-window','');
    }else if(link.hasAttribute('data-draft-window')){
      link.removeAttribute('target');link.removeAttribute('data-draft-window');
    }
  });
  const box=report.querySelector('[data-repeating]');
  const source=report.elements.retest,advice=report.elements.advice;
  function hasDraft(){
    if(!box.hidden)return true;
    return [...report.querySelectorAll('input:not([type=hidden]),textarea,select:not([name=stage])')]
      .some(f=>f.tagName==='SELECT'?f.selectedIndex>0:f.value.trim()!=='');
  }
  function scrollToTest(){
    form.open=true;
    form.scrollIntoView({block:'start'});
    stage.focus({preventScroll:true});
  }
  function chooseVersion(key){
    const proof=report.elements.proof;
    if(![...proof.options].some(o=>o.value==='work:'+key))return;
    proof.value='work:'+key;
    proof.dispatchEvent(new Event('change',{bubbles:true}));
  }
  for(const button of document.querySelectorAll('[data-record-version]')){
    button.hidden=false;
    button.onclick=()=>{
      if(hasDraft())status.textContent='You have a report in progress. Its source is unchanged. Choose a different version below if needed.';
      else{
        chooseVersion(button.dataset.recordVersion);
        stage.value=current()?.dataset.step??desk.dataset.steps;
        status.textContent='This saved version is selected. Describe what actually happened.';
      }
      scrollToTest();
    };
  }
  for(const a of desk.querySelectorAll('[data-log-step]'))a.addEventListener('click',event=>{
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    const draft=hasDraft();
    const different=stage.value!==a.dataset.logStep;
    status.textContent=different&&draft?'You have a test in progress. Its milestone is unchanged.':'';
    if(!draft)stage.value=a.dataset.logStep;
    scrollToTest();
  });
  stage.addEventListener('change',()=>{status.textContent=''});
  for(const button of document.querySelectorAll('.pp-result [data-retest]')){
    button.hidden=false;
    button.addEventListener('click',()=>{
      if(hasDraft()){
        status.textContent='A report is in progress. Finish it or clear the form before starting a retest.';
        scrollToTest();
        return;
      }
      const article=button.closest('.pp-result'),reply=button.closest('[data-improvement-reply]');
      stage.value=button.dataset.milestone;
      if(article.dataset.original)chooseVersion(article.dataset.original);
      for(const option of stage.options)option.disabled=!option.selected;
      source.value=button.dataset.retest;
      source.disabled=false;
      advice.value=button.dataset.advice??'';
      advice.disabled=!advice.value;
      const title=article.querySelector('h4').textContent;
      box.querySelector('[data-source-title]').textContent='Retesting · '+title+
        (article.dataset.original?' · Original version selected. Change it below to test a new save.':'');
      box.querySelector('[data-source-observed]').textContent='Before · '+article.querySelector('[data-observed]').textContent;
      box.querySelector('[data-retry-proposal]').textContent=reply?
        reply.querySelector('h4').textContent+' · '+reply.querySelector('p').textContent:'';
      box.hidden=false;
      status.textContent='';
      scrollToTest();
    });
  }
  box.querySelector('[data-standalone]').addEventListener('click',event=>{
    event.preventDefault();
    source.value=advice.value='';
    source.disabled=advice.disabled=true;
    for(const option of stage.options)option.disabled=false;
    box.hidden=true;
    status.textContent='The link to the earlier test was removed. Your entries are unchanged.';
    scrollToTest();
  });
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
