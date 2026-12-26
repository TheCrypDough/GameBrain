export function scenePanel(form,selectPassage,onChange,setFilling,screen){
  const panel=form.querySelector('[data-crew]');
  if(!panel)return;
  const el=tag=>form.querySelector('[data-crew-'+tag+']');
  const {endpoint,project,receipt,reopen}=panel.dataset;
  const permission=el('mode');
  const keepA=panel.querySelector('[data-keep-a]'),keepB=panel.querySelector('[data-keep-b]');
  const ask=panel.querySelector('[data-ask-crew]'),direction=panel.querySelector('[data-direction]');
  const button=el('control'),note=el('message'),use=el('use'),restore=el('restore');
  const value=key=>form.elements.namedItem(key).value;
  const selected=pin=>pin.decision===value('decision')&&pin.start===Number(value('start'))&&pin.end===Number(value('end'));
  const actions={approve:'Approve the six assignments',pause:'Pause crew',resume:'Resume crew'};
  const match=()=>review?.pin&&selected(review.pin);
  const fields=new Map();
  let review,active,timer,pending=false,undo,request=panel.dataset.request,sequence=0;
  const tell=text=>{if(note.textContent!==text)note.textContent=text};
  const element=(tag,words)=>{const node=document.createElement(tag);node.textContent=words;return node};
  function sync(){
    if(ask)ask.disabled=pending||!value('end')||form.querySelector('button[type=submit]').disabled;
    const changed=!!review&&!match();
    restore.hidden=!changed||review.stale;
    button.disabled=pending||changed&&review.action!=='pause';
    use.disabled=pending||changed;
    el('preview').disabled=use.disabled;
    el('again').disabled=pending;
    el('retry').disabled=pending;
    el('undo').hidden=!undo;
    const mismatch=[...fields.values()].some(pin=>!selected(pin));
    el('source').hidden=!mismatch;
    el('source').textContent=mismatch?'Some of these lines came from a different passage. Return to that passage or check the lines before saving.':'';
    panel.querySelectorAll('[data-crew-id]').forEach(b=>{b.disabled=pending;b.setAttribute('aria-pressed',String(active===b.dataset.crewId))});
  }
  if(permission){
    const terms=el('terms').textContent,submit=ask.textContent;
    permission.onchange=()=>{
      const auto=permission.value==='yolo';
      el('terms').textContent=auto?'This enables automatic planning for specialist conversations and the Main Studio Agent. This mission starts immediately.':terms;
      ask.textContent=auto?'Allow automatic planning and start':submit;
    };
  }
  // Directions and explicit outcomes belong to the selected occurrence.
  // Switching paragraphs must never silently send the previous one's notes.
  const drafts=new Map(),key=()=>value('start')+'-'+value('end');
  const notes=[direction,keepA,keepB];
  for(const field of notes)field.addEventListener('input',()=>drafts.set(key(),notes.map(f=>f.value)));
  form.addEventListener('passagechange',()=>{
    const saved=drafts.get(key());
    notes.forEach((f,i)=>{f.value=saved?.[i]??''});
    if(keepA.value||keepB.value)keepA.closest('details').open=true;
    sync();
  });
  form.addEventListener('input',event=>{
    const name=event.target.name;
    if(!name)return;
    fields.delete(name);
    if(undo?.some(([key])=>key===name))undo=null;
    sync();
  });
  form.addEventListener('submit',event=>{
    if(!el('source').hidden&&!window.confirm('Keep suggestions from a different passage in this take?')){
      event.preventDefault();
      event.stopImmediatePropagation();
      el('source').scrollIntoView({block:'center'});
    }
  });
  function suggestions(){
    const suggested={...review.proposal.fields};
    if(review.kept&&el('literal').checked){
      suggested.leftLater=review.kept.leftValue;
      suggested.rightLater=review.kept.rightValue;
    }
    return suggested;
  }
  function apply(lines=suggestions()){
    const changes=[];
    for(const [key,text] of Object.entries(lines)){
      const field=form.elements.namedItem(key);
      if(!field||field.value.trim())continue;
      changes.push([key,field.value]);
      field.value=text;
      fields.set(key,review.pin);
    }
    if(!changes.length){
      tell('Every field already has an entry. Clear one to try a crew suggestion.');
    }else{
      undo=changes;
      onChange();
      tell((undo.length===1?'Filled one empty field.':'Filled '+undo.length+' empty fields.')+
        ' Review the wording before saving. Your existing words are unchanged.');
    }
    sync();
  }
  async function verified(next){
    if(pending||!match()||form.closest('[aria-busy="true"]'))return;
    const last=review;
    setFilling(true);
    tell('Checking the passage and crew…');
    try{
      const refreshed=await load(active);
      if(!refreshed?.proposal||last.id!==active||!match()||form.closest('[aria-busy="true"]'))return;
      if(last.reviewed!==refreshed.reviewed||JSON.stringify(last.proposal)!==JSON.stringify(refreshed.proposal)){
        tell('The reading changed. Check both paths again before filling.');
        return;
      }
      next();
    }finally{
      setFilling(false);
      sync();
    }
  }
  use.onclick=()=>verified(apply);
  async function useLine(key,text){
    let focus=note;
    await verified(()=>{
      const field=form.elements.namedItem(key);
      if(!field||suggestions()[key]!==text)return;
      if(!field.value.trim())apply({[key]:text});
      else tell('Your entry is still in place.');
      focus=field;
    });
    focus.focus();
  }
  el('preview').onclick=()=>verified(()=>screen(el('preview'),{
    proposed:review.proposal.fields,fill:suggestions(),kept:review.kept,literal:el('literal').checked,
    replies:review.replies.map(r=>r.name),useLine
  }));
  el('undo').onclick=()=>{
    for(const [key,text] of undo??[]){
      const field=form.elements.namedItem(key);
      if(key==='film')for(const radio of field)radio.checked=radio.value===text;
      else field.value=text;
      fields.delete(key);
    }
    undo=null;
    tell('Removed the last fill.');
    sync();
    use.focus();
  };
  restore.onclick=()=>{
    selectPassage(review.pin.start,review.pin.end,true);
    sync();
    (review.proposal?use:button).focus();
  };
  function showTurns(rows){
    const list=el('turns');
    for(const [i,row] of rows.entries()){
      const existing=list.children[i],state=row.body?'Replied':i===rows.findIndex(r=>!r.body)?'Next':'Waiting';
      if(existing?.dataset.phase===state&&existing.dataset.route===row.route)continue;
      const part=document.createElement('details'),heading=element('summary',row.name);
      part.dataset.phase=state;
      part.dataset.route=row.route;
      heading.append(element('small',state+(row.route!=='Local default'&&!row.body?' · '+row.route:'')));
      part.append(heading,element('small',row.route),element('p',row.job));
      if(row.body){const words=element('p',row.body);words.className='prose';part.append(words)}
      if(!existing){list.append(part);continue}
      part.open=existing.open;
      const focused=existing.contains(document.activeElement);
      existing.replaceWith(part);
      if(focused)heading.focus({preventScroll:true});
    }
  }
  function compare({fields:f,reason,check,warnings},data){
    const {start,end}=data.pin;
    el('quote').textContent=document.querySelector('[data-body]').value.slice(start,end);
    el('clue').textContent=f.clue;
    el('reminder').textContent=f.reminder;
    el('paths').replaceChildren(...['left','right'].map((key,i)=>{
      const part=document.createElement('div');
      part.append(element('strong','AB'[i]+' · '+f[key]));
      for(const [name,suffix] of [[data.kept?'Your outcome':'Proposed outcome','Value'],['Now','Reply'],['Later','Later']]){
        part.append(element('small',name),element('p',f[key+suffix]));
      }
      return part;
    }));
    el('why').textContent=f[f.film]+' · '+reason;
    el('check').textContent=check;
    el('warnings').textContent=warnings.join(' ');
  }
  function show(data,select){
    if(review?.id!==data.id){
      el('turns').replaceChildren();
      el('literal').checked=!!data.kept;
    }
    review=data;
    active=data.id;
    const {action,replies,proposal,stale,dispatch}=data;
    if(select&&!stale)selectPassage(data.pin.start,data.pin.end,true);
    el('compose').hidden=true;
    el('board').hidden=false;
    el('open').href=project+'/missions/'+active;
    el('again').hidden=false;
    el('retry').hidden=true;
    el('ruling').hidden=!proposal;
    el('ending').hidden=!data.kept;
    use.hidden=!proposal;
    el('preview').hidden=!proposal;
    button.hidden=!action;
    if(action)button.textContent=actions[action];
    el('count').textContent=stale?'Earlier discussion':replies.filter(r=>r.body).length+' of '+replies.length+' replies';
    el('destinations').textContent=stale?'':'Models · '+[...new Set(replies.map(r=>r.route))].join(' / ');
    el('kept').textContent=data.kept&&!stale&&!proposal?'Your outcome A · '+data.kept.leftValue+'\nYour outcome B · '+data.kept.rightValue:'';
    if(stale){
      el('turns').replaceChildren();
      el('paths').replaceChildren();
      el('quote').textContent='';
      tell('The passage, permissions or evidence changed. The original mission is preserved. Reopen the chapter to ask again.');
      return;
    }
    showTurns(replies);
    const next=replies.find(r=>!r.body);
    const failed=['failed','uncertain','needs-evidence','interrupted','cancelled'].includes(next?.state);
    const lead=data.direction?'Your direction · '+data.direction+'\n\n':'';
    const status=proposal?'A proposal is ready. Check the crew’s words before using them.':
      failed?'Open the mission to review the stopped assignment.':
      action==='approve'?'Review the passage and six assignments. Approval sends this text and the earlier replies to the listed models.':
      action==='resume'?'Crew paused. The current assignment may still finish.':
      !dispatch?'Dispatch is held on the Studio host.':next?'Next · '+next.name:'Open the full mission to see what happened.';
    tell(lead+status);
    if(proposal){
      compare(proposal,data);
    }else if(action==='pause'&&!failed&&dispatch){
      timer=setTimeout(check,2100);
    }
    el('retry').hidden=!!proposal;
  }
  function remember(data){
    if(panel.querySelector('[data-crew-id="'+data.id+'"]'))return;
    const history=el('history'),b=element('button','Reading at character '+(data.pin.start+1));
    b.type='button';b.className='quiet';b.dataset.crewId=data.id;
    history.prepend(b);
    if(history.children.length>8)history.lastElementChild.remove();
  }
  async function load(id,fields,select=false,background=false){
    if(pending)return;
    const attempt=++sequence;
    clearTimeout(timer);
    pending=!background;
    sync();
    if(fields)tell(id?'Updating the mission…':'Preparing the six assignments…');
    try{
      const response=await fetch(endpoint+(id?'?mission='+encodeURIComponent(id):''),{
        redirect:'error',headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(15000),
        ...(fields&&{method:'POST',body:new URLSearchParams(fields)})
      });
      const data=await response.json();
      if(attempt!==sequence)return;
      if(!response.ok){tell(data.error||'Reopen the chapter to check the crew.');return}
      if(!id){
        request=data.next;
        panel.dataset.scope=data.scopeId;
        const mode=panel.dataset.mode=fields.mode;
        if(permission)el('first').hidden=true;
        if(ask){
          ask.textContent=mode==='mission'?'Draft crew mission':'Ask the crew now';
          el('terms').textContent=mode==='mission'?'Approve the mission before the crew begins.':'Automatic planning is on. Asking starts this mission.';
        }
      }
      remember(data);
      show(data,select);
      return data;
    }catch{
      if(attempt!==sequence)return;
      tell('Could not confirm the crew update. Your draft is still here. Check the connection before trying again.');
      if(id&&active===id)el('retry').hidden=false;
    }finally{
      if(attempt===sequence){pending=false;sync()}
    }
  }
  button.onclick=()=>load(active,{intent:review.action,reviewed:review.reviewed});
  el('retry').onclick=()=>load(active);
  if(ask)ask.onclick=()=>{
    const {scope,mode}=panel.dataset;
    const leftValue=keepA.value.trim(),rightValue=keepB.value.trim();
    if(!!leftValue!==!!rightValue){
      tell('Give the crew both outcomes or leave both blank.');
      keepA.closest('details').open=true;
      (leftValue?keepB:keepA).focus();
      return;
    }
    load(null,{requestId:request,scopeId:scope,mode:!scope&&permission?permission.value:mode,receipt,
      decision:value('decision'),start:value('start'),end:value('end'),direction:direction.value,leftValue,rightValue});
  };
  el('again').onclick=()=>{
    clearTimeout(timer);
    sequence++;
    if(match()&&!review.stale&&!drafts.has(key())){
      direction.value=review.direction;
      keepA.value=review.kept?.leftValue??'';
      keepB.value=review.kept?.rightValue??'';
      drafts.set(key(),notes.map(f=>f.value));
    }
    if(keepA.value||keepB.value)keepA.closest('details').open=true;
    review=active=null;
    el('compose').hidden=false;
    el('board').hidden=true;
    tell('');
    sync();
    direction.focus();
  };
  el('history').onclick=event=>{
    const id=event.target.dataset.crewId;
    if(id)load(id,null,true);
  };
  function check(){
    clearTimeout(timer);
    if(active&&panel.open&&!document.hidden&&!review?.proposal)load(active,null,false,true);
  }
  panel.addEventListener('toggle',check);
  document.addEventListener('visibilitychange',check);
  sync();
  if(reopen)load(reopen,null,true);
}
