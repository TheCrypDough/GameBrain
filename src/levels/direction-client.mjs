export function directLevel(root,previous,request,pause){
  const box=root.querySelector('[data-lv-direction]');
  if(!box)return;
  const el=key=>box.querySelector('[data-lv-'+key+']');
  const brief=el('brief'),fixed=[...box.querySelectorAll('[data-lv-keep]')];
  const send=el('prepare'),review=el('review-request'),status=el('invite-message');
  const observation=el('observation').textContent;
  const chosen=()=>fixed.filter(input=>input.checked);
  let pending;
  const compare=el('compare');
  if(compare)compare.onclick=()=>{
    const panel=root.querySelector('[data-ac-team]');
    if(!panel)return;
    pause();
    for(const details of panel.querySelectorAll('[data-ac-compare]'))details.open=true;
    panel.open=true;
    panel.querySelector('summary').focus({preventScroll:true});
    panel.scrollIntoView({block:'start'});
  };
  function refresh(){
    const count=chosen().length,space=brief.maxLength-brief.value.length;
    el('count').textContent=space+' characters left';
    el('fixed').textContent=count?count+' fixed. The rest are open to proposals.':'All settings open to proposals.';
    for(const input of fixed)input.disabled=!input.checked&&count>=Number(box.dataset.lvDirection);
    for(const block of box.querySelectorAll('.lv-person')){
      const n=block.querySelectorAll('[data-lv-keep]:checked').length;
      block.querySelector('[data-lv-held]').textContent=n?' · '+n+' fixed':'';
    }
    send.disabled=!brief.value.trim();
    review.hidden=true;
    status.textContent='';
    el('include').disabled=brief.value.includes(observation);
  }
  box.oninput=refresh;
  el('include').onclick=()=>{
    const value=[brief.value.trim(),observation].filter(Boolean).join('\n');
    if(value.length>brief.maxLength){
      status.textContent='Shorten the request by '+(value.length-brief.maxLength)+' characters to fit the observation.';
      brief.focus();return;
    }
    brief.value=value;refresh();
    brief.focus();
  };
  send.onclick=async()=>{
    if(box.inert||send.disabled)return;
    const content={brief:brief.value,keep:chosen().map(field=>field.dataset.lvKeep)};
    const signature=JSON.stringify(content);
    if(pending?.signature!==signature)pending={signature,id:crypto.randomUUID()};
    pause();
    box.inert=true;
    status.textContent='Preparing assignments…';
    try{
      const project=root.dataset.project;
      const result=await request(project+'/levels/'+previous+'/crew',{...content,request:pending.id});
      review.href=project+'/workspace/'+result.id;
      review.hidden=false;
      send.disabled=true;
      status.textContent='Workflow '+result.version+' saved. Review the plan before starting the team.';
    }catch(e){status.textContent=e.message;}
    finally{box.inert=false;(review.hidden?send:review).focus();}
  };
  refresh();
}
