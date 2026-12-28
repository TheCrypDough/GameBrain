export function connectCritique(root,request){
  const form=root.querySelector('[data-critique]');
  if(!form)return;
  const dialog=form.closest('dialog');
  const problem=form.querySelector('[data-review-error]');
  const created=form.querySelector('[data-created]');
  const submit=form.querySelector('button[type=submit]');
  const record=root.querySelector('[data-ws-decision]');
  let drafts=[],requestId=root.dataset.wsId;
  const node=(tag,text)=>{
    const el=document.createElement(tag);
    el.textContent=text;
    return el;
  };
  function select(){
    const picks=[...root.querySelectorAll('[data-piece]:checked')];
    const list=form.querySelector('[data-selected-text]');
    const roles=form.querySelector('[data-selection]');
    list.replaceChildren();roles.replaceChildren();
    let size=0;
    drafts=picks.map((input,i)=>{
      const {fields,role,held}=JSON.parse(input.dataset.piece);
      const label='D'+(i+1);
      roles.append(node('p',label+' · '+role));
      for(const [name,text] of Object.entries(fields)){
        if(name==='check'||name==='handoff')continue;
        size+=text.length;
        list.append(node('dt',label+'.'+name+(held?.includes(name)?' · Fixed by creator':'')),node('dd',text));
      }
      return {id:input.closest('[data-delivery]').dataset.delivery,stamp:input.dataset.stamp};
    });
    const valid=picks.length>0&&picks.length<=6&&size<=4700;
    if(submit)submit.disabled=!valid;
    problem.textContent=valid?'':'Choose one to six drafts, up to 4,700 characters together.';
    created.hidden=true;
    dialog.showModal();
  }
  root.addEventListener('click',event=>{
    if(event.target.closest('[data-request-review]'))select();
    if(event.target.closest('[data-dismiss]'))dialog.close();
    const add=event.target.closest('[data-use-reading]');
    if(add){
      const name=add.parentNode.querySelector('h4').textContent;
      const content=add.parentNode.querySelector('[data-reading-text]').textContent;
      const result=record.elements.result;
      const value=[result.value.trimEnd(),name+' · proposal\n'+content].filter(Boolean).join('\n\n');
      if(value.length>result.maxLength){
        const message=root.querySelector('[data-export-error]');
        message.textContent='The note has too little room for this whole reading. Copy the part you want to keep.';
        message.scrollIntoView({block:'center'});
        return;
      }
      result.value=value;
      result.dispatchEvent(new Event('input',{bubbles:true}));
      result.focus();
    }
  });
  dialog.addEventListener('cancel',event=>{if(form.hasAttribute('aria-busy'))event.preventDefault()});
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!submit||submit.disabled)return;
    const body={scope:form.dataset.critique,request:requestId,drafts,includeBrief:!!form.elements.brief?.checked,
      focus:form.elements.question.value};
    const controls=form.querySelectorAll('input,textarea,button');
    for(const el of controls)el.disabled=true;
    form.setAttribute('aria-busy','true');
    problem.textContent='Preparing the mission…';
    try{
      const {id,nextRequest}=await request(location.pathname+'/review',body);
      const next=node('a','Open review mission ↗');
      next.className='ws-run';
      next.href=root.dataset.workspace+'/missions/'+id;
      next.target='_blank';
      next.rel='noopener';
      created.replaceChildren(next);
      created.hidden=false;
      problem.textContent='Review saved. Your decision stays here.';
      requestId=nextRequest;
      next.focus();
    }catch(error){
      problem.textContent=error.message||'Check your connection and retry.';
    }finally{
      form.removeAttribute('aria-busy');
      for(const el of controls)el.disabled=false;
      submit.disabled=!created.hidden;
    }
  });
  if(location.hash==='#draft-reviews'){
    const recent=root.querySelector('.ws-critique');
    if(recent)recent.open=true;
  }
}
