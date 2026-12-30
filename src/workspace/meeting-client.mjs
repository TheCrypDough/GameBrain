
// Only opaque, stamped field references cross the request boundary.
// Studio resolves them against a single meeting in the current project.
export function carryMeeting(form){
  const button=form.querySelector('[data-mt-submit]')??form.querySelector('button'),notice=form.querySelector('[role=status]');
  const selection=form.elements.namedItem('selection');
  const original=new URL(form.action),recipient=form.querySelector('[data-mt-recipient]');
  const hint=form.querySelector('[data-mt-job]'),defaultHint=hint?.textContent;
  function changed(){
    if(form.dataset.stale)return;
    const fields=[...form.querySelectorAll('input[type=checkbox]')];
    if(recipient){
      const role=recipient.value;
      const dest=new URL(original);
      if(role){dest.searchParams.delete('job');dest.searchParams.set('solo',role);}
      form.action=dest.href;
      hint.textContent=role?recipient.selectedOptions[0].dataset.task:defaultHint;
      button.textContent=role?'Prepare individual request →':'Prepare the next crew →';
    }
    const chosen=fields.filter(field=>field.checked);
    for(const item of fields)item.disabled=!item.checked&&chosen.length>=6;
    for(const label of form.querySelectorAll('[data-mt-count]')){
      const count=label.closest('details').querySelectorAll('input:checked').length;
      label.textContent=count?' · '+count+' selected':'';
    }
    button.disabled=!chosen.length||chosen.length>6;
    notice.textContent=chosen.length?chosen.length+' of 6 fields · Review before sending':'No fields selected';
    selection.value=JSON.stringify(chosen.map(field=>field.value));
  }
  form.addEventListener('change',changed);
  window.addEventListener('pageshow',changed);
  form.addEventListener('submit',event=>{
    changed();
    if(button.disabled)event.preventDefault();
  });
  changed();
  return changed;
}

export function invite(form,path,request,requestId){
  const pick=name=>form.querySelector('[data-mt-'+name+']');
  const topic=pick('topic'),target=pick('target'),options=pick('choices'),status=pick('status'),save=pick('save');
  const inputs=Array.from(options.querySelectorAll('input'));
  let selected=[],serial=0,review=null,saving=false,dirty=false;
  form.addEventListener('input',()=>{dirty=true;});
  form.addEventListener('change',()=>{dirty=true;});
  window.addEventListener('beforeunload',event=>{
    if(dirty){event.preventDefault();event.returnValue=true;}
  });
  const stamp=()=>JSON.stringify([topic.value,target.value,selected]);
  function stale(){
    serial++;
    review=null;
    save.disabled=true;
    options.hidden=true;
    pick('turns').replaceChildren();
    pick('makers').hidden=true;
    pick('agenda').querySelector('summary').hidden=true;
    pick('name').textContent='Choose a team for this question';
    pick('heading').textContent='Suggest departments to review the next step.';
    status.textContent='';
  }
  function output(node,value,where){
    const el=document.createElement(node);
    el.textContent=value;
    where.append(el);
    return el;
  }
  function show(view){
    selected=[...view.selected];
    pick('name').textContent=view.targetName;
    pick('makers').textContent='Main can recommend one of these people for the first assignment. '+view.makers.join(' · ');
    pick('makers').hidden=false;
    const agenda=pick('agenda');
    agenda.open=!view.all;
    agenda.querySelector('summary').hidden=!view.all;
    pick('heading').textContent=view.all?
      '17 participants · The Project Lead assigns the work and the Director proposes a direction. Nine departments respond. Four more compare their proposals, then the Producer and Main recommend a first step. Everyone receives your question and assignments. Only the listed fields pass between roles. Review models and usage before sending.':
      'The Project Lead opens the meeting. When connected in Canvas, everyone sees the request and assignments. Each speaker also receives the proposal fields listed below.';
    pick('turns').replaceChildren();
    for(const turn of view.turns){
      const item=output('li','',pick('turns'));
      output('strong',turn.author,item);
      output('span',turn.job,item);
      if(turn.receives)output('small','Receives '+turn.receives,item);
    }
    for(const field of inputs){
      const place=selected.indexOf(field.value);
      field.checked=place!==-1;
      field.disabled=!Object.hasOwn(view.reasons,field.value);
      field.closest('label').querySelector('small').textContent=(place>=0?(place+1)+' · ':'')+(view.reasons[field.value]??'Excluded in your question');
    }
    pick('invited').textContent=selected.map(id=>view.turns.find(t=>t.id===id).author).join(' → ');
    options.hidden=!!view.all;
    review={stamp:stamp(),plan:{key:'department-call',brief:topic.value,target:view.target,departments:view.all?'all':[...selected]}};
    save.disabled=false;
    status.textContent='Ready to review with '+(1+view.turns.length)+' people. Nothing sent.';
    if(view.all&&window.matchMedia('(max-width:720px)').matches)pick('name').scrollIntoView({block:'center'});
  }
  async function preview(auto,all=false){
    if(saving)return;
    const seq=++serial;
    review=null;
    save.disabled=true;
    if(!topic.value.trim()){
      stale();
      status.textContent='Write one question for the team.';
      topic.focus();
      return;
    }
    if(!auto&&selected.length===0){
      pick('turns').replaceChildren();
      pick('makers').hidden=true;
      pick('invited').textContent='No departments selected.';
      status.textContent='Choose at least one department.';
      return;
    }
    if(all||auto||selected.length>3){
      pick('turns').replaceChildren();
      pick('agenda').querySelector('summary').hidden=true;
      options.hidden=true;
      pick('name').textContent='Checking the roster…';
      pick('heading').textContent='';
    }
    pick('makers').hidden=true;
    status.textContent='Checking the roster…';
    try{
      const reply=await request(path+'/suggest',{key:'department-call',brief:topic.value,
        target:target.value||null,departments:all?'all':auto?null:selected});
      if(seq===serial)show(reply);
    }catch(error){
      if(seq===serial)status.textContent=error.message;
    }
  }
  topic.addEventListener('input',stale);
  target.addEventListener('change',stale);
  if(form.dataset.mtOpening){
    const {view,error}=JSON.parse(form.dataset.mtOpening);
    if(topic.value!==topic.defaultValue||target.value!==(target.querySelector('option[selected]')?.value??''))stale();
    else if(view)show(view);
    else status.textContent=error;
  }
  pick('pick').onclick=()=>preview(true);
  pick('all').onclick=()=>preview(true,true);
  for(const input of inputs)input.onchange=()=>{
    if(input.checked&&selected.length>=3){
      input.checked=false;
      status.textContent='Remove one department before adding another.';
      return;
    }
    selected=selected.filter(id=>id!==input.value);
    if(input.checked)selected.push(input.value);
    void preview(false);
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if(saving)return;
    if(!review||review.stamp!==stamp()){await preview(true);return;}
    saving=true;
    const fields=Array.from(form.elements).filter(f=>!f.disabled);
    for(const item of fields)item.disabled=true;
    status.textContent='Saving the meeting…';
    try{
      const reply=await request(path+'/save',{request:requestId,parent:form.dataset.parent||null,plan:review.plan});
      dirty=false;
      location.assign(path+'/'+reply.id);
    }catch(error){
      for(const item of fields)item.disabled=false;
      saving=false;
      status.textContent=error.message;
    }
  };
}
