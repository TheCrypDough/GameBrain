// The selection is shared with the handoff editor. A review sends only
// the pinned keys and its own question, never a draft handoff or the brief.
export function compareReplies({root,path,element,request,issue,selected}){
  const el=key=>root.querySelector('[data-rc-'+key+']');
  const panel=el('dialog');
  if(!panel)return ()=>{};
  const form=el('council'),open=el('compare'),close=el('close'),rule=el('rule');
  const target=el('target'),question=el('focus'),submit=el('submit');
  const evidence=el('evidence'),error=el('problem'),created=el('created');
  let requestId=root.dataset.wsId,finished='',sending=false,take=[];
  const eligible=input=>input.hasAttribute('data-rc-eligible');
  function body(){
    return {scope:form.dataset.rcCouncil,lineup:root.querySelector('[data-rc-form]').dataset.rcForm,
      take,target:target.value,focus:question.value.trim()};
  }
  function highlight(){
    [...evidence.children].forEach((line,i)=>line.toggleAttribute('data-targeted',take[i]===target.value));
    created.hidden=finished!==JSON.stringify(body());
    if(submit)submit.disabled=!created.hidden;
  }
  open.onclick=()=>{
    const picked=selected();
    const choices=picked.filter(eligible);
    if(!choices.length)return;
    const last=target.value;
    take=picked.map(input=>input.value);
    target.replaceChildren(...choices.map(input=>new Option(input.dataset.rcEligible,input.value)));
    if(choices.some(input=>input.value===last))target.value=last;
    evidence.replaceChildren(...picked.map(input=>element('p','Step '+input.dataset.rcCheck+' · '+input.dataset.wsLine,'ws-pre')));
    error.textContent='';
    highlight();
    panel.showModal();
    panel.scrollTop=0;
  };
  target.onchange=question.oninput=highlight;
  close.onclick=()=>panel.close();
  panel.addEventListener('cancel',event=>{if(sending)event.preventDefault();});
  form.onsubmit=async event=>{
    event.preventDefault();
    if(!submit||submit.disabled||sending)return;
    const draft=body();
    sending=true;
    for(const control of form.elements)control.disabled=true;
    error.textContent='Preparing review…';
    try{
      const {id,nextRequest}=await request(path+'/lineups/review',{...draft,request:requestId});
      const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(v);
      if(!uuid(id)||!uuid(nextRequest)||id===nextRequest||requestId===nextRequest)
        throw new Error('No valid review receipt. Retry with these same details to recover the mission.');
      finished=JSON.stringify(draft);
      requestId=nextRequest;
      const links=[['Open mission ↗',root.dataset.workspace+'/missions/'+id],
        ['Review readings ↗',path+'/lineups?replies='+draft.lineup+'#review-'+id]];
      created.replaceChildren(...links.map(([name,url])=>{
        const link=element('a',name,'ws-run');
        link.href=url;link.target='_blank';link.rel='noopener';
        return link;
      }));
      error.textContent='Review saved. The handoff is still a draft.';
    }catch(failure){
      issue(error,failure);
    }finally{
      sending=false;
      for(const control of form.elements)control.disabled=false;
      highlight();
      if(!created.hidden)created.querySelector('a').focus();
      else error.scrollIntoView({block:'nearest'});
    }
  };
  return ()=>{
    const picks=selected();
    open.disabled=!picks.some(eligible);
    rule.textContent=open.disabled?(picks.length?
      'Add an editable proposal. Fixed wording, checks and handoff notes can be references.':
      'Choose a proposal below. You can compare work from different steps.'):
      picks.length+(picks.length===1?' field ready.':' fields ready.')+' Preview what the two judges will see.';
  };
}
