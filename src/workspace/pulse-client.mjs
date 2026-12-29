// This monitor reads saved state only. Mission approval and handoff
// controls remain explicit user actions in the Producer room.
const labels={
  queued:'Queued',sending:'Sending',starting:'Starting',running:'Working',completed:'Replied',
  interrupted:'Interrupted',failed:'Failed',cancelled:'Cancelled','needs-evidence':'Check reply'
};
const holds=new Set(['interrupted','failed','cancelled','needs-evidence']);
const active=new Set(['running','starting','sending']);
function node(tag,content,cls){
  const item=document.createElement(tag);
  if(content)item.textContent=content;
  if(cls)item.className=cls;
  return item;
}
function link(label,href,cls){
  const a=node('a',label,cls);a.href=href;return a;
}
function taskName(t){
  return Object.hasOwn(labels,t.state)?labels[t.state]:'Waiting';
}
function description(step,dispatch){
  if(step.transfer){
    const {state,upstream,sources}=step.transfer;
    const ids=sources?' steps '+sources.map(s=>s.position).join(', '):' step '+upstream;
    return {line:({held:'On hold after',paused:'Paused after',waiting:'Waiting for'})[state]+ids,
      attention:state==='held'};
  }
  const {tasks,state,retired}=step;
  const done=tasks.filter(t=>t.state==='completed').length;
  const finished=done===tasks.length;
  const held=tasks.some(t=>holds.has(t.state));
  const approval=state==='draft';
  const now=tasks.find(t=>active.has(t.state))??tasks.find(t=>t.state==='queued');
  const line=finished?'Replies ready':held?'Needs attention':approval?'Awaiting approval':
    retired?'Review changed permissions':state==='paused'?'Paused':now?now.name+' · '+taskName(now):
      dispatch?'In queue':'Waiting for a worker';
  return {line,finished,done,approval,attention:!finished&&(held||approval||retired),now};
}

// Preserve focus when a count changes while someone is on a link. Leave
// an open list of names open as the next specialist starts.
function update(region,parts){
  const current=document.activeElement;
  const here=region.contains(current);
  const find=el=>{
    if(el.tagName==='A')return el.getAttribute('href');
    const group=el.closest('[data-pr-batch]');
    return group?[group.dataset.prBatch,group.dataset.prVersion,el.dataset.prAction].join('/'):el.tagName;
  };
  const key=here?find(current):null;
  const open=region.querySelector('details')?.open;
  region.replaceChildren(...parts);
  if(open&&region.querySelector('details'))region.querySelector('details').open=true;
  if(here){
    const replacement=[...region.querySelectorAll('summary,a,button')].find(n=>find(n)===key);
    const target=replacement??region;
    if(target===region)region.tabIndex=-1;
    target.focus({preventScroll:true});
  }
}

function fillStep(row,step,brief,base){
  const parts=[];
  if(step.transfer){
    const t=step.transfer;
    row.dataset.prTransfer=t.state;
    parts.push(node('p',brief.line));
    const list=node('div','','pr-expected');
    for(const src of t.sources??[t]){
      if(t.sources)list.append(node('b','Step '+src.position));
      for(const f of src.fields)list.append(node('p',f.author+' → '+f.label));
      if(src.mission)list.append(link(t.sources?'Open step '+src.position+' →':'Open source mission →',base+'/missions/'+src.mission));
    }
    parts.push(list);
    if(t.reason)parts.push(node('p',t.reason,'pr-warn'));
    if(t.review==='pending')parts.push(node('p','Your review is required before the next step.'));
    else if(t.review){
      const open=link('Review this handoff →',base+'/workspace/lineups?handoff='+t.review);
      open.dataset.hoOpen='';
      open.classList.add('ws-run');
      parts.push(open);
    }
  }else{
    delete row.dataset.prTransfer;
    row.classList.remove('pr-waiting');
    const {tasks,mission,workflow,editor}=step;
    const {done,line,approval,finished}=brief;
    const url=base+'/missions/'+mission;
    const work=base+'/workspace/'+workflow;
    const tools=node('div','','ws-line');
    const count=done+' of '+tasks.length+' tasks finished';
    const state=node('p',line+' · '+count,brief.attention?'pr-warn':finished?'pr-done':'');
    state.dataset.prCounted=String(done);
    const meter=node('progress');
    meter.setAttribute('aria-label','Step '+step.position+' · '+count);
    meter.max=tasks.length;meter.value=done;
    if(finished){
      const editorLink=link(editor.label+' →',base+editor.path,'ws-main');
      editorLink.dataset.prEditor='';
      tools.append(editorLink);
      if(step.rehearsal){
        const play=link('Play both teams →',base+step.rehearsal,'ws-run');
        play.dataset.prPlay='';
        tools.prepend(play);
      }
    }
    const open=link(approval?'Review and approve →':'View mission',url,finished?'':'ws-run');
    if(approval)open.dataset.prApprove='';
    tools.append(open);
    if(done)tools.append(link('Read replies',work+'#team-work'));
    tools.append(link('Open saved workflow',work));
    const detail=node('details');
    detail.append(node('summary','Specialists · '+tasks.length));
    const names=node('ul');
    for(const t of tasks){
      const line=node('li');
      line.append(link(t.name,url+'#task-'+t.id),node('span',taskName(t),
        t.state==='completed'?'pr-done':holds.has(t.state)?'pr-warn':''));
      names.append(line);
    }
    detail.append(names);
    parts.push(state,meter,tools);
    if(step.incoming)for(const {position,mission:from,fields,revision} of step.incoming.sources??[step.incoming]){
      const receipt=node('p','','pr-received');
      receipt.append(link('From step '+position+(revision?' · revised v'+revision:''),base+'/missions/'+from),
        ' · '+fields.map(f=>f.author+' / '+f.label).join(' · '));
      parts.push(receipt);
    }
    parts.push(detail);
  }
  update(row.querySelector('[data-pr-activity]'),parts);
}

function batchControls(batches){
  return batches.map(({batch,stamp,positions,paused,held,waiting})=>{
    const box=node('div','','pr-batch');
    box.dataset.prBatch=batch;box.dataset.prVersion=stamp;
    box.append(node('strong','Pending steps · '+positions.join(', ')),node('p',held?
      'Open the held step to review its status. Stopping affects all pending steps in this group.':paused?
      'Handoffs paused. Current missions keep their own controls.':
      'Each step waits for all tasks in its source mission.'));
    const buttons=node('div','','ws-line');
    function action(key,name){
      const button=node('button',name);
      button.type='button';button.dataset.prAction=key;
      buttons.append(button);
    }
    if(waiting)action('pause','Pause handoffs');
    if(paused)action('resume','Resume handoffs');
    action('stop','Stop pending steps');
    box.append(buttons,node('p','Only pending handoffs change. Existing missions keep their state.','ws-caption'));
    return box;
  });
}

export function watchProducer(form,path){
  const box=form.querySelector('[data-pr-watch]');
  if(!box)return;
  const find=key=>form.querySelector('[data-pr-'+key+']');
  const message=find('now'),updateButton=find('update'),toggle=find('follow'),hint=find('connection');
  const first=JSON.parse(box.dataset.prWatch),base=path.slice(0,-'/workspace'.length);
  const url=path+'/lineups?watch='+first.id;
  const positions=new Map(first.steps.map(step=>[step.position,step]));
  const shown=new Map();
  let groups,paused=false,finished=false,outdated=false,timer,request,retired=false,failures=0;
  const dispatch=box.hasAttribute('data-pr-worker');
  function redraw(data){
    if(data.id!==first.id||data.idle!==first.idle||data.steps.length!==positions.size||
      data.steps.some(s=>{
        const old=positions.get(s.position);
        return !old||old.mission&&(old.mission!==s.mission||old.workflow!==s.workflow);
      })){
      outdated=true;
      return;
    }
    let done=0,total=0,count=0,attention,working;
    for(const step of data.steps){
      const row=form.querySelector('[data-pr-stage="'+step.position+'"]');
      const state=description(step,dispatch);
      const signature=JSON.stringify(step);
      if(shown.get(step.position)!==signature){
        fillStep(row,step,state,base);
        shown.set(step.position,signature);
      }
      if(step.mission){
        count++;done+=state.done;total+=step.tasks.length;
        positions.set(step.position,step);
      }
      if(state.attention&&!attention)attention='Step '+step.position+' · '+state.line;
      if(state.now&&!working)working='Step '+step.position+' · '+state.line;
    }
    const stamp=JSON.stringify(data.batches);
    if(groups!==stamp){
      update(find('groups'),batchControls(data.batches));
      groups=stamp;
    }
    finished=!data.batches.length&&done===total;
    const current=done+' of '+total+' replies'+(data.batches.length?' in current missions':'');
    const status=attention||working||(finished?'Review the results':dispatch?'Following the crew':'Waiting for a worker');
    const summary=status+' · '+current;
    if(summary!==message.textContent)message.textContent=summary;
    find('missions').textContent=count+(count===1?' mission':' missions');
    const waiting=find('waiting');
    if(waiting){
      waiting.hidden=!data.batches.length;
      find('results').hidden=!!data.batches.length;
    }
  }
  function controls(){
    updateButton.disabled=!!request||outdated;
    toggle.hidden=outdated||finished;
    toggle.textContent=paused?'Resume updates':'Pause updates';
    const status=outdated?'Assignments or permissions changed. Refresh to review the new setup. Your current selections are still visible.':
      failures?'Update unavailable. These are the last known results. Check your connection or sign in again.':
      paused?'Updates paused. The crew can still work.':finished?'Missions finished. Check the proposals before using them.':
      'Updates while this room is open.';
    if(status!==hint.textContent)hint.textContent=status;
  }
  function schedule(){
    clearTimeout(timer);
    if(!paused&&!finished&&!outdated&&!retired&&!request&&!document.hidden){
      timer=setTimeout(refresh,failures?Math.min(30000,5000*failures):3000);
    }
  }
  async function refresh(){
    if(outdated||request||retired||document.hidden)return;
    if(form.inert){schedule();return;}
    clearTimeout(timer);
    const next=request=new AbortController();
    const timeout=setTimeout(()=>next.abort(),12500);
    try{
      const result=await fetch(url,{redirect:'error',cache:'no-store',signal:next.signal,headers:{accept:'application/json'}});
      if(!result.ok)throw new Error('Status unavailable.');
      const data=await result.json();
      if(request!==next||form.inert)return;
      redraw(data);failures=0;
    }catch{
      if(request===next)failures++;
    }finally{
      clearTimeout(timeout);
      if(request===next){request=null;controls();schedule();}
    }
  }
  function suspend(){
    clearTimeout(timer);
    request?.abort();request=null;
  }
  updateButton.onclick=refresh;
  toggle.onclick=()=>{
    paused=!paused;
    if(paused)suspend();else refresh();
    controls();
  };
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)suspend();
    else if(!paused&&!finished)refresh();
  });
  window.addEventListener('pagehide',()=>{retired=true;suspend();});
  window.addEventListener('pageshow',event=>{
    if(event.persisted){retired=false;if(!paused&&!finished)refresh();}
  });
  redraw(first);controls();schedule();
}
