// Keep the draft out of the polling feed. Only routing labels and scoped
// receipt keys go to this client, never a credential or account fingerprint.
export function setupLeadReview({focusDialog,focusForm,base,posts}){
  const find=selector=>focusDialog.querySelector(selector);
  const focusDrafts=new Map();
  const focusKey=()=>focusForm.elements.briefId.value+':'+focusForm.elements.expectedScopeId.value;
  const fields=focusForm.elements;
  const leave=focusDialog.querySelector('[data-leave-review]');
  const read=focusDialog.querySelector('[data-read-brief]');
  const pick=find('[data-head-pick]');
  const preset=pick.querySelector('[data-review-preset]');
  const details=pick.querySelector('[data-head-details]');
  const seats=Array.from(pick.querySelectorAll('[data-head]'));
  const count=find('[data-review-count]');
  const selected=()=>seats.filter(seat=>seat.checked);
  const fillSelection=ids=>{
    const roles=ids??preset.selectedOptions[0].dataset.roles?.split(',')??[];
    for(const seat of seats)seat.checked=roles.includes(seat.value);
  };
  const panel=find('[data-review-models]');
  const destination=find('[data-show-models]');
  const refresh=find('[data-reload-routes]');
  const submit=find('[data-submit-review]');
  const status=find('[data-focus-status]');
  let routes=JSON.parse(panel.dataset.reviewModels);
  let quick=false, loading=false, pending=false;
  const members=(group,chosen=[])=>routes.filter(person=>person.core||group==='roundtable'||
    group==='invited'&&(!person.department||chosen.some(seat=>seat.value===person.id)));
  function showDestinations(team) {
    panel.hidden=!routes.length;
    const subscribed=team.filter(member=>member.online).length;
    const missing=team.filter(member=>member.blocked);
    const explicit=team.some(member=>member.key);
    const summary=destination.querySelector('summary');
    summary.textContent=missing.length?'Check '+missing.length+' model '+(missing.length===1?'choice':'choices'):
      subscribed?'Review subscription destinations':explicit?'Review local models':'Local models';
    const list=destination.querySelector('ol');
    list.replaceChildren();
    for(const member of team){
      const item=document.createElement('li');
      const title=document.createElement('strong');
      title.textContent=member.name;
      item.append(title,member.label);
      if(member.blocked){
        item.dataset.unavailable='';
        const link=document.createElement('a');
        link.textContent='Choose model ↗';
        link.href=base+'/team/'+encodeURIComponent(member.id);
        link.target='_blank';
        link.rel='noopener';
        item.append(' · ',link);
      }
      list.append(item);
    }
    const message=panel.querySelector('[data-client-count]');
    message.hidden=!subscribed;
    message.textContent='Up to '+subscribed+' subscription '+(subscribed===1?'request':'requests')+
      '. Project text can leave this device through the listed services.';
    if(subscribed||explicit||missing.length||pending)destination.open=true;
    return missing.length>0;
  }
  const updateTeam=()=>{
    const full=fields.group.value==='roundtable',invited=fields.group.value==='invited';
    const choices=selected();
    pick.hidden=!invited;
    fields.reviewHeads.disabled=!invited;
    fields.reviewHeads.value=choices.map(seat=>seat.value).join(',');
    pick.querySelector('[data-head-summary]').textContent=choices.map(seat=>seat.dataset.head).join(' · ');
    const size=full?Number(count.dataset.total):Number(count.dataset.leadsSize)+(invited?1+choices.length:0);
    const missing=showDestinations(members(fields.group.value,choices));
    submit.disabled=loading||pending||missing||invited&&!choices.length;
    count.textContent=invited&&!choices.length?'Select at least one department.':
      size+' contributors · One planning assignment each';
    find('[data-with-history]').hidden=!full;
    fields.reviewHistory.disabled=!full;
    if(!full)fields.reviewHistory.checked=false;
  };
  focusDialog.addEventListener('cancel',event=>{if(leave.disabled)event.preventDefault();});
  focusForm.addEventListener('input',event=>{
    if(quick)return;
    if(event.target===preset){
      fillSelection();
      details.open=preset.value==='custom';
    }else if(event.target.matches('[data-head]'))preset.value='custom';
    if(event.target.tagName!=='TEXTAREA')updateTeam();
    focusDrafts.set(focusKey(),{goal:fields.reviewGoal.value,guard:fields.reviewGuard.value,
      group:fields.group.value,include:fields.reviewHistory.checked,preset:preset.value,heads:selected().map(seat=>seat.value)});
  });
  leave.onclick=()=>focusDialog.close('cancel');
  refresh.onclick=async()=>{
    if(loading||leave.disabled)return;
    loading=refresh.disabled=leave.disabled=true;
    updateTeam();
    status.textContent='Refreshing model choices…';
    try{
      const response=await fetch(base+'/canvas/lead-models',{headers:{Accept:'application/json'},
        cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
      const data=await response.json();
      if(!response.ok||data.scopeId!==fields.expectedScopeId.value){
        status.textContent=data.error||'Permissions changed. Reopen the brief under the current settings.';
        pending=true;
        return;
      }
      routes=data.choices;
      pending=false;
      status.textContent='Choices refreshed. Review the list before sending.';
      destination.open=true;
    }catch{
      pending=true;
      status.textContent='Could not confirm the current models. Refresh choices before sending.';
    }finally{
      loading=refresh.disabled=leave.disabled=false;
      updateTeam();
    }
  };
  function open(tools,quickGroup){
    if(focusDialog.open)return;
    quick=quickGroup!==undefined;
    find('[data-focus-fields]').hidden=quick;
    fields.reviewGoal.disabled=fields.reviewGuard.disabled=quick;
    find('#lc-focus-title').textContent=quick?'Review the team':'Focus the review';
    find('[data-quick-roundtable]').hidden=quickGroup!=='roundtable';
    destination.open=false;
    const yolo=tools.dataset.mode==='yolo';
    const roundtable=Boolean(tools.querySelector('[name=group][value=roundtable]'));
    fields.briefId.value=tools.elements.briefId.value;
    fields.expectedScopeId.value=tools.elements.expectedScopeId.value;
    const draft=quick?{group:quickGroup}:focusDrafts.get(focusKey());
    fields.reviewGoal.value=draft?.goal??'';
    fields.reviewGuard.value=draft?.guard??'';
    for(const radio of fields.group){
      if(radio.value){
        radio.closest('label').hidden=!roundtable;
        radio.disabled=!roundtable;
      }
      radio.checked=radio.value===(roundtable?draft?.group??'':'');
    }
    preset.value=draft?.preset??'picture';
    fillSelection(draft?.heads);
    details.open=preset.value==='custom';
    fields.reviewHistory.checked=Boolean(draft?.include);
    updateTeam();
    const body=tools.closest('[data-post]')?.querySelector('[data-brief-body]')?.textContent;
    read.hidden=!body;
    read.open=false;
    read.querySelector('p').textContent=body??'';
    find('[data-review-mode]').textContent=yolo?'Scoped YOLO · Starts immediately using your assigned models.':
      'Mission approval · You review the draft before anyone starts.';
    submit.textContent=yolo?'Run review · Scoped YOLO':quick?'Draft review':'Draft focused review';
    status.textContent=pending?'Refresh choices before sending.':'';
    focusDialog.returnValue='';
    focusDialog.showModal();
    focusDialog.scrollTop=0;
  }
  posts.addEventListener('click',event=>{
    const tools=event.target.closest('[data-frame-review]')?.closest('[data-leads]');
    if(tools)open(tools);
  });
  return {
    intercept(tools,submitter){
      const group=submitter?.value==='roundtable'?'roundtable':'';
      if(!pending&&!members(group).some(person=>person.blocked||person.key))return false;
      open(tools,group);
      return true;
    },
    include(body){
      if(loading||pending||submit.disabled)return false;
      if(!body.get('group'))body.delete('group');
      if(quick)body.delete('reviewHistory');
      else if(!body.has('reviewHistory'))body.set('reviewHistory','current');
      for(const person of members(fields.group.value,selected())){
        if(person.key)body.set('model-'+person.id,person.key);
      }
      return true;
    },
    waiting:()=>pending,
    changed(){
      pending=true;
      if(focusDialog.open)destination.open=true;
    },
    finish(){
      if(!quick)focusDrafts.delete(focusKey());
      focusDialog.close('sent');
    }
  };
}
