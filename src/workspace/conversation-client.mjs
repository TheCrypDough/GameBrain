import {carryMeeting} from './meeting-client.mjs';

const colors=['sage','sun','sky','rose'];
const labels={waiting:'Waiting',queued:'Queued',sending:'Sending',starting:'Starting',running:'Working',
  completed:'Replied',interrupted:'Interrupted',failed:'Failed',cancelled:'Cancelled','needs-evidence':'Check reply'};
function el(tag,text,klass){
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(klass)node.className=klass;
  return node;
}

function line(field,author){
  const label=el('label',undefined,'tk-answer');
  const box=el('input');
  box.type='checkbox';
  box.value=field.key;
  box.dataset.title=author+' · '+field.label;
  const text=el('span');
  const value=el('span',field.value);
  value.dir='auto';
  text.append(el('strong',field.label+(field.fixed?' · Fixed by you':'')),value);
  if(field.check)text.append(el('small','Check the approval wording in this proposal.','ws-claim'));
  label.append(box,text);
  return label;
}
function speaker(item,i,mission,ask,base){
  const card=el('li');
  const initials=item.name.split(/\s+/u).filter(n=>n!=='&').slice(0,2).map(s=>s[0]).join('').toUpperCase();
  const badge=el('span',initials,'tk-badge '+colors[i%colors.length]);
  badge.setAttribute('aria-hidden','true');
  const body=el('div');
  const head=el('header');
  const link=el('a',item.name);
  link.href=mission+'#task-'+item.id;
  const status=el('small');
  head.append(link,status);
  const job=el('p');
  const reply=el('div');
  body.append(head,job);
  const receives=item.receives?el('small','Receives '+item.receives,'tk-from'):null;
  if(receives)body.append(receives);
  body.append(reply);
  const respond=el('button','Reply to '+item.name,'tk-direct');
  respond.type='button';
  respond.onclick=()=>ask(item.role);
  const actions=el('div','','tk-actions');
  actions.append(respond);
  function openDecision(label,suffix,title){
    const link=el('a',label+' ↗');
    link.href=base+'/decisions'+suffix;
    link.target='_blank';
    link.rel='noopener';
    link.setAttribute('aria-label',title+' (new tab)');
    return link;
  }
  if(i)actions.append(openDecision('Review decision','?reply='+item.id,'Review decision from '+item.name));
  const saved=el('div','','tk-recorded');
  body.append(actions,saved);
  card.id='speaker-'+item.id;
  card.append(badge,body);
  card.tabIndex=-1;
  let stamp,recorded;
  function draw(data){
    status.textContent=labels[data.state]??'Check mission';
    card.dataset.state=data.state;
    actions.hidden=data.state!=='completed';
    const decisions=JSON.stringify(data.choices);
    if(decisions!==recorded){
      recorded=decisions;
      saved.replaceChildren(...data.choices.map(d=>{
        const label=(d.outcome==='accepted'?'Accepted':'Rejected')+' · '+d.title;
        const link=openDecision(label,'?saved='+d.id+'#decision-'+d.id,label);
        link.dataset.outcome=d.outcome;
        return link;
      }));
    }
    const text=data.assigned?'Lead assignment · '+data.job:data.job;
    if(job.textContent!==text)job.textContent=text;
    const fields=data.fields;
    const key=JSON.stringify(fields);
    if(stamp===key)return;
    stamp=key;
    if(!i){
      reply.textContent=data.state==='completed'?'Assignments sent to the team.':'';
      return;
    }
    if(!fields.length){
      reply.textContent=data.state==='completed'?'Open the mission to check this reply.':'';
      return;
    }
    const first=fields.find(f=>f.opening)??fields[0];
    const more=el('details');
    const title=el('summary','Other proposals');
    const chosen=el('span');
    chosen.dataset.mtCount='';
    title.append(chosen);
    more.append(title,...fields.filter(f=>f!==first).map(f=>line(f,data.name)));
    reply.replaceChildren(line(first,data.name));
    if(fields.length>1)reply.append(more);
  }
  return {card,draw};
}


// Open the decision list only at the creator's request. The proposal selector
// belongs to both modes. These independent choices apply to a reply only.
function chooseDirections(read,url,sync){
  const box=read('decisions'),out=read('result'),list=read('options'),reload=read('read');
  const picked=new Map();
  let loading=false,loaded=false;
  function count(){
    read('included').textContent=picked.size?'· '+picked.size+' selected':'· optional';
    for(const item of list.children){
      const selected=picked.has(item.dataset.id);
      item.setAttribute('aria-pressed',String(selected));
      item.querySelector('small').textContent=selected?'✓ Include in reply':'Include in reply';
      item.disabled=!selected&&picked.size>=3;
    }
    sync();
  }
  function option(d){
    const item=el('button');
    item.type='button';
    item.dataset.outcome=d.outcome;
    item.dataset.id=d.id;
    const title=(d.outcome==='accepted'?'Creator accepted':'Creator rejected')+' · '+d.title;
    const body=el('span',d.direction);
    body.dir='auto';
    item.append(el('strong',title),body,el('small'));
    item.onclick=()=>{
      if(picked.has(d.id))picked.delete(d.id);
      else if(picked.size<3)picked.set(d.id,JSON.stringify(d));
      count();
    };
    return item;
  }
  async function load(){
    if(loading||box.inert)return;
    loading=reload.disabled=list.inert=true;
    sync();
    out.textContent='Looking up decisions…';
    try{
      const response=await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw new Error();
      const options=await response.json();
      const removed=[...picked.keys()].filter(id=>!options.some(d=>d.id===id&&picked.get(id)===JSON.stringify(d)));
      removed.forEach(id=>picked.delete(id));
      list.replaceChildren(...options.map(option));
      out.textContent=removed.length?'A previous choice is no longer listed and was cleared. Check the selection.':
        options.length?'Recent decisions · '+options.length:'No decisions yet. Review a reply first.';
      loaded=true;
    }catch{
      out.textContent='Could not refresh decisions. Check the connection and try again.';
    }finally{
      loading=reload.disabled=list.inert=false;
      count();
    }
  }
  box.ontoggle=()=>{if(box.open&&!loaded)void load();};
  reload.onclick=()=>void load();
  return {ids:()=>[...picked.keys()],loading:()=>loading};
}

function replies(root,read,form,session){
  const ask=root.querySelector('#tk-question');
  const continueTo=form.querySelector('[data-mt-submit]');
  const text=read('text'),who=read('who'),how=read('wish'),save=read('save');
  const history=read('history'),base=root.dataset.path+'/workspace';
  let writing=false,busy=false,saved=false,signature;
  const directions=chooseDirections(read,base+'/'+session.id+'?directions='+session.mission,sync);
  function sync(){
    read('how').hidden=!who.value;
    read('length').textContent=text.value.length+' / 420';
    read('quote').disabled=busy||!!text.value.trim();
    save.disabled=busy||directions.loading()||!writing||!text.value.trim()||!!form.dataset.stale;
  }
  function mode(reply){
    if(busy)return;
    writing=reply;
    read('answer').setAttribute('aria-pressed',String(reply));
    read('next').setAttribute('aria-pressed',String(!reply));
    read('compose').hidden=save.hidden=!reply;
    read('job').hidden=continueTo.hidden=reply;
    if(!reply)read('problem').hidden=true;
    sync();
    if(reply){
      text.focus({preventScroll:true});
      text.scrollIntoView({block:'center'});
    }
  }
  read('answer').onclick=()=>mode(true);
  read('quote').onclick=()=>{
    if(text.value.trim()||busy)return;
    text.value=session.brief;
    sync();
    text.focus();
  };
  read('next').onclick=()=>mode(false);
  text.oninput=who.onchange=sync;
  window.addEventListener('beforeunload',event=>{
    if(!saved&&text.value.trim()){event.preventDefault();event.returnValue=true;}
  });
  window.addEventListener('pageshow',event=>{
    if(!event.persisted)return;
    if(saved){location.reload();return;}
    mode(writing);
  });
  form.addEventListener('submit',event=>{if(writing)event.preventDefault();});
  ask.onsubmit=async event=>{
    event.preventDefault();
    if(busy||directions.loading()||!writing||saved||!text.value.trim()||form.dataset.stale)return;
    const plan={key:'follow-meeting',turn:session.mission,who:who.value||null,
      brief:text.value,teach:!!who.value&&how.value==='learn',
      selected:JSON.parse(form.elements.namedItem('selection').value)};
    const ids=directions.ids();
    if(ids.length)plan.directions=ids;
    const data={request:session.request,parent:session.id,plan};
    const trouble=read('problem');
    busy=true;
    trouble.hidden=true;
    text.disabled=who.disabled=how.disabled=save.disabled=true;
    read('decisions').inert=form.querySelector('.tk-chat').inert=true;
    save.textContent='Saving for review…';
    try{
      const response=await fetch(base+'/save',{method:'POST',redirect:'error',
        headers:{accept:'application/json'},body:new URLSearchParams({data:JSON.stringify(data)})});
      const result=await response.json();
      if(!response.ok||!result.id){
        trouble.textContent=result.error||'Check your question and selected proposals.';
        trouble.hidden=false;
        return;
      }
      saved=true;
      location.assign(base+'/'+result.id);
    }catch{
      trouble.textContent='Could not confirm the save. Check your Studio connection. Your draft stays here.';
      trouble.hidden=false;
    }finally{
      if(!saved){
        busy=false;
        text.disabled=who.disabled=how.disabled=false;
        read('decisions').inert=form.querySelector('.tk-chat').inert=false;
        save.textContent='Save follow-up for review →';
        sync();
      }
    }
  };
  mode(false);
  function update(entries){
    sync();
    const hash=JSON.stringify(entries);
    if(hash===signature)return;
    signature=hash;
    history.hidden=!entries.length;
    history.querySelector('ul').replaceChildren(...entries.map(item=>{
      const li=el('li');
      const link=el('a','v'+item.version+' · '+item.title);
      link.href=base+'/'+item.id;
      li.append(link,el('small',item.brief));
      return li;
    }));
  }
  function address(role){
    if(busy||form.dataset.stale)return;
    who.value=role;
    mode(true);
  }
  return {address,update};
}

export function followConversation(root){
  if(!root)return;
  const read=key=>root.querySelector('[data-tk-'+key+']');
  const form=root.querySelector('[data-mt-carry]');
  const initial=JSON.parse(root.dataset.room);
  root.removeAttribute('data-room');
  const url=root.dataset.path+'/workspace/'+initial.id+'?updates='+initial.mission;
  const conversation=replies(root,read,form,initial);
  const rows=initial.speakers.map((s,i)=>speaker(s,i,read('mission').href,conversation.address,root.dataset.path));
  read('speakers').append(...rows.map(r=>r.card));
  const carry=carryMeeting(form);
  const pause=read('auto'),refresh=read('refresh');
  let last=initial,paused=false,disposed=false,failures=0,timer,inFlight,stale=false;
  let shown;
  function picked(){
    carry();
    const signature=form.elements.namedItem('selection').value;
    if(signature===shown)return;
    shown=signature;
    read('selection').replaceChildren(...[...form.querySelectorAll('input:checked')].map(input=>{
      const entry=el('li');
      const jump=el('a',input.dataset.title);
      jump.href='#';
      jump.onclick=event=>{
        event.preventDefault();
        const more=input.closest('details');
        if(more)more.open=true;
        input.focus();
        input.scrollIntoView({block:'center'});
      };
      entry.append(jump);
      return entry;
    }));
  }
  form.addEventListener('change',picked);
  function notice(text){
    const alert=read('alert');
    alert.textContent=text;
    alert.hidden=!text;
  }
  function render(data){
    if(data.id!==initial.id||data.mission!==initial.mission||data.speakers.length!==rows.length||
      data.speakers.some((current,i)=>{
        const prior=last.speakers[i];
        return current.id!==prior.id||current.role!==prior.role||
          prior.fields.length&&JSON.stringify(current.fields)!==JSON.stringify(prior.fields);
      })){
      stale=true;
      form.dataset.stale='true';
      read('save').disabled=true;
      pause.hidden=true;
      refresh.disabled=true;
      for(const field of form.elements)field.disabled=true;
      read('latest').disabled=true;
      notice('An earlier reply changed. Reopen the meeting to review the current text.');
      return;
    }
    for(const [i,row] of rows.entries())row.draw(data.speakers[i]);
    const now=read('status');
    if(now.textContent!==data.status)now.textContent=data.status;
    read('progress').value=data.completed;
    read('total').textContent=data.completed+' of '+rows.length+' done';
    const maker=data.jobs.find(o=>o.id===data.recommended);
    const note=read('maker');
    note.hidden=!maker&&!data.outside;
    if(maker)note.textContent='Main suggests '+maker.name+'. '+maker.task;
    else if(data.outside)note.textContent=data.outside+' is outside the planned team. Check the assignment.';
    last=data;
    conversation.update(data.followups);
    if(data.done&&document.activeElement===pause)refresh.focus({preventScroll:true});
    pause.hidden=data.done;
    read('latest').disabled=data.completed===0;
    picked();
  }
  read('latest').onclick=()=>{
    const latest=last.speakers.findLastIndex(row=>row.state==='completed');
    if(latest<0)return;
    rows[latest].card.focus({preventScroll:true});
    rows[latest].card.scrollIntoView({block:'center'});
  };
  function schedule(){
    clearTimeout(timer);
    if(last.done||disposed||stale||document.hidden||paused||inFlight)return;
    timer=setTimeout(update,failures?Math.min(60000,4000*2**failures):last.canRun?3500:10000);
  }
  async function update(){
    if(disposed||inFlight||stale)return;
    clearTimeout(timer);
    const current=new AbortController();
    inFlight=current;
    refresh.setAttribute('aria-busy','true');
    refresh.setAttribute('aria-disabled','true');
    const timeout=setTimeout(()=>current.abort(),12000);
    try{
      const response=await fetch(url,{signal:current.signal,cache:'no-store',redirect:'error',headers:{accept:'application/json'}});
      if(!response.ok)throw new Error();
      const data=await response.json();
      if(inFlight!==current)return;
      failures=0;
      notice('');
      render(data);
    }catch{
      if(inFlight!==current)return;
      failures++;
      notice('Update unavailable. Showing the last replies. Check your Studio connection.');
    }finally{
      clearTimeout(timeout);
      if(inFlight===current){
        inFlight=null;
        refresh.removeAttribute('aria-busy');
        refresh.removeAttribute('aria-disabled');
        refresh.disabled=stale;
        schedule();
      }
    }
  }
  function cancel(){
    clearTimeout(timer);
    inFlight?.abort();
    inFlight=null;
    refresh.removeAttribute('aria-busy');
    refresh.removeAttribute('aria-disabled');
    refresh.disabled=stale;
  }
  pause.onclick=()=>{
    paused=!paused;
    pause.textContent=paused?'Resume updates':'Pause updates';
    if(paused)cancel();else void update();
  };
  refresh.onclick=()=>void update();
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)cancel();
    else if(!paused)void update();
  });
  window.addEventListener('pagehide',()=>{disposed=true;cancel();});
  window.addEventListener('pageshow',event=>{
    if(event.persisted){disposed=false;if(!paused)void update();}
  });
  render(initial);
  rows.find(row=>'#'+row.card.id===location.hash)?.card.focus();
  schedule();
}
followConversation(document.querySelector('.talk[data-room]'));
