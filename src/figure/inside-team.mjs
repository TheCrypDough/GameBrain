import {viewpointNotes,showViewpoint} from './inside-talk.mjs';
import {readPlay,fixedMotion} from './inside-rules.mjs';

export function insideTeam(root,spec,{read,display,changed,busy,leave,source,recordings}){
  const el=k=>root.querySelector('[data-ip-'+k+']');
  const panel=el('team'),form=el('invite');
  const {team,plan}=spec;
  el('crew').onclick=()=>{
    panel.open=true;
    (el('all')??form.elements.namedItem('note')).focus();
    panel.scrollIntoView({block:'start'});
  };
  const field=el('department'),checks=Array.from(form.querySelectorAll('[data-ip-hold]'));
  const meeting=()=>field?.value==='meeting';
  function selections(){
    if(!field)return;
    el('meeting').hidden=!meeting();
    el('movie-crew').hidden=meeting();
    const active=root.querySelector('[data-edit="speak"]').checked;
    el('keep').hidden=!active;
    for(const input of checks){
      const key=input.dataset.ipHold;
      const value=root.querySelector('[data-dialogue="'+key+'"]').value.trim();
      const label=el('current="'+key+'"');
      if(input.value!==value||!active||!meeting())input.checked=false;
      input.value=value;
      const long=value.length>+input.dataset.limit;
      input.disabled=!value||long||/\s{2}|[^\S ]/u.test(value);
      label.textContent=input.disabled?(long?'Over '+input.dataset.limit+' characters.':
        !value?'Add this line first.':'Use a single space between words.'):value;
    }
  }
  if(field)field.onchange=selections;
  selections();
  const locked=()=>meeting()?checks.filter(c=>c.checked&&!c.disabled).map(c=>c.dataset.ipHold):undefined;
  let writing=false,stamp,token;
  form.onsubmit=async event=>{
    event.preventDefault();
    if(busy()||writing)return;
    const message=el('invited');
    let settings,lines;
    try{settings=read();lines=recordings();}catch(e){message.textContent=e.message;return;}
    const note=form.elements.namedItem('note').value;
    const speaker=source();
    const encounter=locked();
    const before=JSON.stringify([settings,note,speaker,encounter,lines]);
    if(stamp!==before){token=crypto.randomUUID();stamp=before;}
    writing=true;
    message.textContent='Preparing the crew…';
    try{
      const response=await fetch(location.pathname+'?crew=prepare',{method:'POST',redirect:'error',headers:{accept:'application/json'},
        body:new URLSearchParams({data:JSON.stringify({request:token,note,settings,speaker,encounter,lines})})});
      if(!response.headers.get('Content-Type')?.includes('application/json'))throw Error('Reopen this scene and sign in again.');
      const result=await response.json();
      if(!response.ok||!result.id)throw Error(result.error??'Check the brief and the scene.');
      const url=spec.base+'/workspace/'+encodeURIComponent(result.id);
      let same=false;
      try{same=before===JSON.stringify([read(),form.elements.namedItem('note').value,source(),locked(),recordings()]);}catch{}
      if(!same||busy()){
        const link=document.createElement('a');link.href=url;link.textContent='Open the prepared discussion';
        message.replaceChildren('Your later changes are still here. ',link);return;
      }
      leave(url);
    }catch(e){message.textContent=e.message;}
    finally{writing=false;}
  };
  if(!team?.groups.length)return action=>{if(action!=='read')selections();};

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
        side?.[prop]===value&&!(prop==='gesture'&&fixedMotion(plan[settings.slot].avatar));
      if(!match)selected.delete(item);
    }
    const cautions=el('cautions');
    cautions.replaceChildren();
    const draft=structuredClone(settings);
    const offers=group().items;
    for(const item of offers){
      if(item.slot==='talk')(draft.talk??={})[item.prop]=item.value;
      else if(item.prop==='reply')draft[item.slot].reply=item.value;
      else if(item.prop==='question')draft.question=item.value;
    }
    const shown=viewpointNotes(settings);
    const proposals=viewpointNotes(draft).filter(note=>!shown.some(current=>
      current.text===note.text&&JSON.stringify(current.checks)===JSON.stringify(note.checks)));
    showViewpoint(cautions,proposals);
    cautions.hidden=!cautions.childElementCount;
    for(const button of box().querySelectorAll('[data-ip-item]')){
      const item=group().items[Number(button.dataset.ipItem)];
      const applied=selected.has(item);
      const fixed=item.prop==='gesture'&&fixedMotion(plan[settings.slot].avatar);
      const first=item.slot==='talk'&&!settings.talk;
      button.disabled=applied||fixed||first;
      button.textContent=applied?'In this draft':first?'Try the set first':fixed?'Uses imported motion':'Try this';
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
      const compatible=proposals.filter(item=>!item.issue&&!(item.prop==='gesture'&&fixedMotion(plan[next.slot].avatar)));
      if(!compatible.length){message.textContent='These suggestions need different shots or a Studio performer.';return;}
      if(!next.talk&&compatible.some(i=>i.slot==='talk')){
        const keys=['name','greeting','choice','fallback','return'];
        if(!keys.every(key=>compatible.some(item=>item.slot==='talk'&&item.key===key))){
          message.textContent='Try the set to add the first meeting, then change one line at a time.';return;
        }
        next.talk={gate:'none'};
      }
      for(const {slot,prop,value} of compatible){
        if(!slot)next[prop]=value;
        else if(prop==='cut')next[slot].first=next[slot].last=value;
        else next[slot][prop]=value;
      }
      const checked=readPlay(next,plan,spec.figures.length===2);
      last={prior,credit:[...selected.keys()]};
      for(const item of compatible)selected.set(item,true);
      changed();display(checked);sync(checked);selections();
      if(checked.talk&&compatible.some(i=>i.slot==='talk'))el('visits').open=true;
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
    changed();display(last.prior);sync(last.prior);selections();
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
  return (action,fields)=>{
    if(action==='read'){
      if(fields)sync(fields);
      if(!selected.size)return;
      return {id:team.id,mission:group().mission,items:[...selected.keys()].map(({task,key})=>({task,key})),
        ...(team.basis&&{basis:team.basis})};
    }
    selections();reset(action==='clear');
  };
}
