import {readView,viewLabel} from './look.mjs';

const room=document.querySelector('[data-shot-matches]');
const screen=room.querySelector('[data-footage]');
if(screen){
  let ready;
  room.addEventListener('click',async event=>{
    const action=event.target.closest('[data-copy-times],[data-detach]');
    if(action){
      if(action.disabled)return;
      const draft=action.closest('[data-draft-view]'),form=action.form;
      const field=form.elements.watch,note=form.elements.reason,status=form.querySelector('output');
      if(action.hasAttribute('data-detach')){
        field.value='';
        field.dispatchEvent(new Event('input',{bubbles:true}));
        draft.hidden=true;
        status.textContent='View removed from draft.';
      }else{
        const v=readView(field.value);
        if(!v)return;
        const at=(n,ms)=>'Shot '+n+' +'+(ms/1000).toFixed(3)+' s';
        const line=at(v.a,v.t)+' → '+at(v.b,v.u)+'.';
        const before=note.value.trimEnd();
        if(before.split('\n').at(-1)===line){note.focus();return}
        const text=[before,line].filter(Boolean).join('\n');
        if(text.length>note.maxLength){
          status.textContent='Shorten the reason to leave room for the two times.';
          return;
        }
        note.value=text;
        note.dispatchEvent(new Event('input',{bubbles:true}));
        status.textContent='';
      }
      note.focus();
      return;
    }
    const button=event.target.closest('[data-check-footage],[data-recall],[data-review-draft]');
    if(!button||button.disabled||screen.open)return;
    ready??=import('./footage.js').then(({footage})=>footage(screen));
    try{
      const show=await ready;
      if(!screen.open&&!button.disabled&&button.isConnected&&!button.closest('[inert]'))show(button);
    }catch{
      ready=null;
      button.textContent='Could not load viewer · Retry';
    }
  });
}
// Fetch advice for one decision on demand. Refreshing must never replace a
// draft, jump to a newer note or open footage without the creator's click.
function suggestions(rows){
  const groups=new Map();
  const line=(parent,tag,text)=>{
    const el=document.createElement(tag);
    el.textContent=text;
    parent.append(el);
    return el;
  };
  for(const {author,body,watch,side,why,check} of rows){
    // Only combine identical comparisons. Free-form replies stay intact.
    const key=side?JSON.stringify([side,why,watch]):Symbol();
    let group=groups.get(key);
    if(!group){
      group=document.createElement('div');
      group.className='mc-proposal';
      groups.set(key,group);
      if(side){
        line(group,'strong',side);
        line(group,'p',why);
        const v=screen&&readView(watch);
        if(v){
          const open=line(group,'button','Try · '+viewLabel(v));
          open.dataset.recall=watch;
          open.type='button';
          open.className='quiet';
        }
      }
    }
    const item=line(group,'article','');
    line(item,'b',author);
    line(item,'p',body??check);
  }
  return groups.values();
}
room.addEventListener('click',async event=>{
  const button=event.target.closest('[data-responses],[data-refresh]');
  if(!button||button.disabled)return;
  const group=button.closest('[data-crew]'),toggle=group.querySelector('[data-responses]');
  const box=group.querySelector('[data-advice]'),id=group.dataset.crew;
  if(button===toggle&&!box.hidden){
    toggle.textContent='Show replies';
    toggle.setAttribute('aria-expanded','false');
    box.hidden=true;
    return;
  }
  const focused=document.activeElement===button;
  toggle.disabled=true;
  toggle.setAttribute('aria-expanded','true');
  toggle.textContent='Hide replies';
  box.hidden=false;
  box.textContent='Checking replies…';
  try{
    const response=await fetch(location.pathname+'?crew='+id,{mode:'same-origin',redirect:'error'});
    if(!response.ok)throw new Error();
    const data=await response.json();
    if(data.id!==id)throw new Error();
    box.textContent=data.rows.length?'':'No shared replies yet. Open Ask the crew to prepare a question.';
    box.append(...suggestions(data.rows));
  }catch{
    box.textContent='Could not load the replies. Check your Studio connection.';
  }finally{
    const refresh=document.createElement('button');
    refresh.type='button';
    refresh.className='quiet';
    refresh.textContent='Refresh replies';
    refresh.dataset.refresh='';
    box.append(document.createElement('br'),refresh);
    toggle.disabled=false;
    if(focused&&document.activeElement===document.body&&group.isConnected){
      (button===toggle?toggle:refresh).focus({preventScroll:true});
    }
  }
});
const search=room.querySelector('.mc-search');
if(search){
  const input=search.querySelector('input'),status=search.querySelector('select');
  const count=room.querySelector('[data-mc-count]');
  const fold=s=>s.normalize('NFKC').trim().toLowerCase();
  const boards=Array.from(room.querySelectorAll('[data-sequence]'),el=>({
    el,name:fold(el.querySelector('[data-board-name]').textContent),detail:el.querySelector('details'),
    shots:Array.from(el.querySelectorAll('[data-status]'),line=>({line,name:fold(line.textContent),key:line.dataset.status}))
  }));
  let filtering=false;
  function apply(){
    const terms=fold(input.value).split(/\s+/u).filter(Boolean);
    const active=terms.length>0||!!status.value;
    let n=0,shown=0;
    for(const board of boards){
      const words=terms.filter(word=>!board.name.includes(word));
      let hits=0;
      for(const s of board.shots){
        s.line.hidden=!!status.value&&s.key!==status.value||!words.every(word=>s.name.includes(word));
        if(!s.line.hidden)hits++;
      }
      board.el.hidden=!hits&&(board.shots.length>0||words.length>0||!!status.value);
      if(!board.el.hidden)shown++;
      n+=hits;
      if(!board.detail)continue;
      board.detail.querySelector('summary').textContent='Shots · '+(active?hits+' of ':'')+board.shots.length;
      if(active){
        if(!filtering)board.wasOpen=board.detail.open;
        board.detail.open=!!hits;
      }else if(filtering)board.detail.open=board.wasOpen;
    }
    filtering=active;
    count.textContent=!active?'':shown?n+' shot'+(n===1?'':'s')+' across '+shown+
      ' sequence'+(shown===1?'':'s'):'No matches. Clear the filters to see all sequences.';
  }
  input.oninput=apply;
  status.onchange=apply;
  search.querySelector('button').onclick=()=>{input.value='';status.value='';apply();input.focus()};
  search.hidden=false;
  window.addEventListener('pageshow',apply);
  apply();
}

const choose=room.querySelector('#sources form');
if(choose){
  const results=room.querySelector('[data-mc-results]');
  const warn=room.querySelector('[data-stale]');
  const fields=Array.from(choose.querySelectorAll('select'));
  function changed(){
    const dirty=fields.some(f=>!f.selectedOptions[0]?.defaultSelected);
    warn.hidden=!dirty;
    results.inert=dirty;
    room.querySelectorAll('[data-selection]').forEach(el=>{el.hidden=dirty});
  }
  choose.onchange=changed;
  window.addEventListener('pageshow',changed);
  changed();
  const dirty=new Set();
  room.addEventListener('input',event=>{
    const form=event.target.closest('[data-mc-form] form');
    if(form)dirty.add(form);
  });
  window.addEventListener('beforeunload',e=>{
    if(dirty.size){e.preventDefault();e.returnValue=true}
  });
  // A decision saves one comparison. Keep other in-progress notes and
  // the current scroll position even in a long sequence.
  let busy=false;
  room.addEventListener('submit',async event=>{
    const form=event.target.closest('[data-mc-form] form');
    if(!form)return;
    event.preventDefault();
    const status=form.querySelector('output');
    if(busy||results.inert){status.textContent='Finish the current selection first.';return}
    const card=form.closest('.mc-change');
    const fields=new URLSearchParams(new FormData(form));
    busy=true;
    const controls=[...form.elements,...card.querySelectorAll('[data-check-footage],[data-recall]')];
    for(const el of controls)el.disabled=true;
    try{
      const response=await fetch(form.action,{method:'POST',body:fields,mode:'same-origin'});
      if(!response.ok||!response.redirected)throw new Error();
      const doc=new DOMParser().parseFromString(await response.text(),'text/html');
      const updated=doc.getElementById(card.id),saved=doc.getElementById('decision-'+fields.get('request'));
      if(!saved||!updated?.contains(saved))throw new Error();
      const history=doc.querySelector('[data-mc-history]');
      if(history)room.querySelector('[data-mc-history]').replaceWith(history);
      room.querySelector('.mc-tally').replaceWith(doc.querySelector('.mc-tally'));
      room.querySelector('#shoot').replaceWith(doc.querySelector('#shoot'));
      changed();
      card.replaceWith(updated);
      dirty.delete(form);
      updated.querySelector('[data-mc-form] summary').focus({preventScroll:true});
      saved.setAttribute('role','status');
      saved.prepend('Saved · ');
    }catch{
      status.textContent='Could not confirm this decision. Your text is here. Check the latest comparison before retrying.';
    }finally{
      busy=false;
      for(const el of controls)el.disabled=false;
    }
  });
}
