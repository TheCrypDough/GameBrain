export function directLevel(root,previous,request,pause){
  for(const id of ['lv','rp'])invite(root,previous,request,pause,id);
}
function invite(root,previous,request,pause,id){
  const attr='data-'+id+'-';
  const box=root.querySelector('['+attr+'direction]');
  if(!box)return;
  const el=key=>box.querySelector('['+attr+key+']');
  const brief=el('brief'),fixed=[...box.querySelectorAll('['+attr+'keep]')];
  const send=el('prepare'),review=el('review-request'),status=el('invite-message');
  const observation=el('observation').textContent;
  const chosen=()=>fixed.filter(input=>input.checked);
  let pending;
  const compare=el('compare');
  if(id==='rp'){
    const jump=root.querySelector('[data-q-invite]');
    if(jump)jump.onclick=()=>{
      pause();
      el('invite').open=true;
      brief.focus({preventScroll:true});
      box.scrollIntoView({block:'start'});
    };
  }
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
    for(const input of fixed)input.disabled=!input.checked&&count>=Number(box.getAttribute(attr+'direction'));
    for(const block of box.querySelectorAll('.lv-person')){
      const n=block.querySelectorAll('['+attr+'keep]:checked').length;
      block.querySelector('['+attr+'held]').textContent=n?' · '+n+' fixed':'';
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
    const content={...(id==='rp'&&{team:'npcreply'}),brief:brief.value,keep:chosen().map(field=>field.getAttribute(attr+'keep'))};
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
