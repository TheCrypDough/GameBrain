import {describe} from './rules.mjs';

export function balanceBrief(rules,{loop,route,trap,partial},prefix=''){
  const goal=describe(rules,rules.goal.items,rules.goal.xp);
  const steps=loop?.steps??trap??route;
  const outcome=loop?'Check a trade worth '+loop.xp+' XP without losing any items. Decide a fair return.':
    trap?'A legal choice blocks the goal. Leave a way to recover.':
    route?'Tune the pacing and preserve a working route.':
    partial?'Look for a simpler path. No solution was found within the search limit.':
      'The goal is unreachable. Adjust storage, costs or XP so it can be completed.';
  const parts=[prefix.trim()||outcome];
  const append=piece=>{if(parts.join(' ').length+piece.length<420)parts.push(piece);};
  const actions=steps?[...new Set(steps)]:rules.moves.map((m,i)=>i);
  const path=steps?.map(i=>rules.moves[i].name).join(' → ');
  if(path)append(path+'.');
  if(!prefix&&route)append((partial?'Known path':'Shortest path')+' takes '+route.length+' turns.');
  append('Target '+goal+'.');
  for(const i of actions){
    const {name,pay,gain,xp,gate}=rules.moves[i];
    append(name+' costs '+(describe(rules,pay)||'nothing')+' and gives '+(describe(rules,gain,xp)||'nothing')+
      (gate?' at '+gate+' XP':'')+'.');
  }
  append('Start with '+(describe(rules,rules.stock.map(s=>s.initial))||'nothing')+'.');
  return parts.join(' ');
}

export function rebalance(root,follow,ask){
  const $=name=>root.querySelector('[data-sy="'+name+'"]');
  const dialog=$('team'),brief=$('team-brief'),save=$('team-save'),link=$('team-link'),status=$('team-note');
  // The next saved request can be made again without a page reload.
  function requestId(){
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
    return Array.from(bytes,(b,i)=>([4,6,8,10].includes(i)?'-':'')+b.toString(16).padStart(2,'0')).join('');
  }
  let cached='',busy=false;
  function edit(){
    save.disabled=busy||!brief.value.trim()||brief.value.length>420;
    status.textContent=brief.value.length+' / 420 characters';
  }
  brief.oninput=edit;
  window.addEventListener('beforeunload',event=>{
    if(busy||link.hidden&&cached&&brief.value!==cached){
      event.preventDefault();event.returnValue=true;
    }
  });
  dialog.oncancel=event=>{if(busy)event.preventDefault();};
  save.onclick=async()=>{
    if(save.disabled||busy||!link.hidden)return;
    busy=true;edit();brief.readOnly=true;
    dialog.querySelector('[data-close]').disabled=true;
    status.textContent='Saving a private workflow…';
    try{
      const data={request:follow.request,parent:follow.parent,plan:{...follow.plan,brief:brief.value}};
      const {id}=await ask(follow.path+'/save',data);
      link.href=follow.path+'/'+id;
      link.hidden=false;save.hidden=true;
      status.textContent='Saved in Workspace. Review the assignments before sending.';
      link.focus();
    }catch(error){
      brief.readOnly=false;
      status.textContent=error.message||'Reopen the workflow and try again.';
      save.disabled=false;
    }finally{busy=false;dialog.querySelector('[data-close]').disabled=false;}
  };
  return (rules,result,prefix)=>{
    if(!link.hidden){
      if(!confirm('The previous request is saved in Workspace. Prepare a new draft?'))return;
      follow.request=requestId();cached='';
      link.hidden=true;save.hidden=false;brief.readOnly=false;
    }
    const generated=balanceBrief(rules,result,prefix);
    if(!cached||cached!==generated&&(!brief.value||brief.value===cached||confirm('Replace your draft with the new balance finding?'))){
      brief.value=generated;cached=generated;
    }
    edit();dialog.showModal();
  };
}
