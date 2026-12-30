import {readPlay} from './inside-rules.mjs';

export function insideTeam(root,spec,{read,display,changed,busy,leave,source}){
  const el=k=>root.querySelector('[data-ip-'+k+']');
  const panel=el('team'),form=el('invite');
  const {team,plan}=spec;
  el('crew').onclick=()=>{
    panel.open=true;
    (el('all')??form.elements.namedItem('note')).focus();
    panel.scrollIntoView({block:'start'});
  };
  let writing=false,stamp,token;
  form.onsubmit=async event=>{
    event.preventDefault();
    if(busy()||writing)return;
    const message=el('invited');
    let settings;
    try{settings=read();}catch(e){message.textContent=e.message;return;}
    const note=form.elements.namedItem('note').value;
    const speaker=source();
    const before=JSON.stringify([settings,note,speaker]);
    if(stamp!==before){token=crypto.randomUUID();stamp=before;}
    writing=true;
    message.textContent='Preparing the crew…';
    try{
      const response=await fetch(location.pathname+'?crew=prepare',{method:'POST',redirect:'error',headers:{accept:'application/json'},
        body:new URLSearchParams({data:JSON.stringify({request:token,note,settings,speaker})})});
      if(!response.headers.get('Content-Type')?.includes('application/json'))throw Error('Reopen this scene and sign in again.');
      const result=await response.json();
      if(!response.ok||!result.id)throw Error(result.error??'Check the brief and the scene.');
      const url=spec.base+'/workspace/'+encodeURIComponent(result.id);
      let same=false;
      try{same=before===JSON.stringify([read(),form.elements.namedItem('note').value,source()]);}catch{}
      if(!same||busy()){
        const link=document.createElement('a');link.href=url;link.textContent='Open the prepared discussion';
        message.replaceChildren('Your later changes are still here. ',link);return;
      }
      leave(url);
    }catch(e){message.textContent=e.message;}
    finally{writing=false;}
  };
  if(!team?.groups.length)return ()=>undefined;

  const group=()=>team.groups[Number(el('group')?.value??0)];
  const box=()=>root.querySelector('[data-ip-group-rows]:not([hidden])');
  const message=el('applied');
  const selected=new Map();
  let last;
  function sync(settings){
    for(const item of selected.keys()){
      const {slot,prop,value}=item;
      const side=settings[slot];
      const match=!slot?settings[prop]===value:prop==='cut'?side.first===value&&side.last===value:
        side[prop]===value&&!(prop==='gesture'&&plan[settings.slot].avatar);
      if(!match)selected.delete(item);
    }
    for(const button of box().querySelectorAll('[data-ip-item]')){
      const item=group().items[Number(button.dataset.ipItem)];
      const applied=selected.has(item);
      const fixed=item.prop==='gesture'&&!!plan[settings.slot].avatar;
      button.disabled=applied||fixed;
      button.textContent=applied?'In this draft':fixed?'Uses imported motion':'Try this';
    }
  }
  function count(){
    if(!selected.size)return 'No proposal credits selected.';
    return selected.size+(selected.size===1?' matching field':' matching fields')+' will be credited on your next build.';
  }
  function apply(proposals){
    if(busy())return;
    try{
      const prior=read();
      const next=structuredClone(prior);
      const compatible=proposals.filter(item=>!item.issue&&!(item.prop==='gesture'&&plan[next.slot].avatar));
      if(!compatible.length){message.textContent='These suggestions need different shots or a Studio performer.';return;}
      for(const {slot,prop,value} of compatible){
        if(!slot)next[prop]=value;
        else if(prop==='cut')next[slot].first=next[slot].last=value;
        else next[slot][prop]=value;
      }
      const checked=readPlay(next,plan,spec.figures.length===2);
      last={prior,credit:[...selected.keys()]};
      for(const item of compatible)selected.set(item,true);
      changed();display(checked);sync(checked);
      el('undo').disabled=false;
      const missed=proposals.length-compatible.length;
      message.textContent=count()+(missed?' '+missed+' unavailable suggestions skipped.':'')+' Play or take control to try it.';
      el('stage').scrollIntoView({block:'center'});
    }catch(e){message.textContent=e.message+' Try the proposals individually.';}
  }
  el('all').onclick=()=>apply(group().items);
  el('all').disabled=false;
  el('undo').onclick=()=>{
    if(!last||busy())return;
    selected.clear();for(const item of last.credit)selected.set(item,true);
    changed();display(last.prior);sync(last.prior);
    message.textContent='Last try undone. '+count();
    el('undo').disabled=true;last=null;
  };
  panel.querySelectorAll('[data-ip-item]').forEach(button=>{
    button.onclick=()=>apply([group().items[Number(button.dataset.ipItem)]]);
  });
  el('group')?.addEventListener('change',()=>{
    for(const row of panel.querySelectorAll('[data-ip-group-rows]'))row.hidden=row.dataset.ipGroupRows!==el('group').value;
    reset();
  });
  function reset(clear=true){
    last=null;el('undo').disabled=true;
    if(clear)selected.clear();
    sync(spec.settings);message.textContent=count();
  }
  if(team.basis){
    for(const item of group().items)selected.set(item,true);
    message.textContent=count();
  }
  sync(spec.settings);
  return (action)=>{
    if(action==='read'){
      if(!selected.size)return;
      return {id:team.id,mission:group().mission,items:[...selected.keys()].map(({task,key})=>({task,key})),
        ...(team.basis&&{basis:team.basis})};
    }
    reset(action==='clear');
  };
}
