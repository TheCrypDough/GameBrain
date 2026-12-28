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
function speaker(item,i,mission){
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
  card.append(badge,body);
  card.tabIndex=-1;
  let stamp;
  function draw(data){
    status.textContent=labels[data.state]??'Check mission';
    card.dataset.state=data.state;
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

export function followConversation(root){
  if(!root)return;
  const read=key=>root.querySelector('[data-tk-'+key+']');
  const form=root.querySelector('[data-mt-carry]');
  const initial=JSON.parse(root.dataset.room);
  root.removeAttribute('data-room');
  const url=root.dataset.path+'/workspace/'+initial.id+'?updates='+initial.mission;
  const rows=initial.speakers.map((s,i)=>speaker(s,i,read('mission').href));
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
    else if(!last.done&&!paused)void update();
  });
  window.addEventListener('pagehide',()=>{disposed=true;cancel();});
  window.addEventListener('pageshow',event=>{
    if(event.persisted){disposed=false;if(!paused)void update();}
  });
  render(initial);
  schedule();
}
followConversation(document.querySelector('.talk[data-room]'));
