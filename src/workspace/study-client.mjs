import {requestId} from '../studio-request.mjs';
import {reviewCrew,visitAssignment} from './study-crew-client.mjs';
import {editRequest} from './study-edit-client.mjs';

// Both editors keep a private draft until the owner has seen the exact
// values. A retry reuses its original request only for identical settings.
export function studyReview(root,info,current,kinds){
  const {key,role,fields,existing,lockLimit}=info;
  const get=name=>root.querySelector(`[data-rl="${name}"]`);
  const share=get('share'),wire=get('wire'),replace=get('replace'),save=get('save');
  const notice=get('notice'),credit=get('credit');
  let packet,dirty=false,retry,saving=false;
  const crew=reviewCrew(root,info,()=>{dirty=false;});
  const edit=editRequest(root,info,current,()=>{dirty=false;});
  function el(tag,style,text){
    const node=document.createElement(tag);
    if(style)node.className=style;
    if(text!==undefined)node.textContent=text;
    return node;
  }
  function review(){
    const trial=current();
    const offer=crew.adoption();
    if(credit){
      const label=credit.closest('label');
      label.hidden=!offer;
      label.querySelector('small').textContent=offer?.label??'';
    }
    packet=null;
    get('facts').replaceChildren();
    get('other').replaceChildren();
    get('replacement').hidden=true;
    notice.textContent='';
    save.disabled=true;
    if(!trial?.ok){
      notice.textContent=trial?'Choose a reachable goal that takes at least one move.':'Correct the settings to continue.';
      return;
    }
    const facts={...trial.facts},solution=!!share?.checked;
    if(!solution)delete facts.solution;
    const changed=[],rest=[];
    let tooLong;
    for(const [field,value] of Object.entries(facts)){
      const {label,limit}=fields.find(f=>f.field===field);
      const old=existing.find(r=>r.role===role&&r.key===field);
      const line=el('div','rl-fact');
      line.append(el('strong','',label),el('p','',value));
      if(value.length>limit)tooLong=label;
      if(old&&old.value!==value){
        line.append(el('small','','Previously · '+old.value));
        changed.push(field);
      }
      get('facts').append(line);
    }
    for(const item of existing){
      if(item.role===role&&Object.hasOwn(facts,item.key))continue;
      rest.push(item);
      get('other').append(el('small','','Kept · '+item.author+' · '+item.label+' · '+item.value));
    }
    get('replacement').hidden=!changed.length;
    if(key==='puzzle'&&!solution&&info.inputs.some(r=>r.field==='solution')){
      notice.textContent='This assignment carries an earlier solution. Remove that input on the assignment first or explicitly share the solution.';
    }else if(key==='puzzle'&&rest.some(r=>r.role===role&&r.key==='solution')){
      notice.textContent='This version already includes a shared solution. Check the sharing box or remove the fixed solution on the assignment first.';
    }else if(tooLong)notice.textContent='Shorten the settings for '+tooLong+'.';
    else if(rest.length+Object.keys(facts).length>lockLimit)notice.textContent='Remove a fixed field on the assignment first. You can keep up to '+lockLimit+'.';
    else if(!get('single').closest('label').hidden&&!get('single').checked)notice.textContent='You have two versions. Confirm which one to save above.';
    else if(changed.length&&!replace.checked)notice.textContent='Compare the changes above, then confirm to save.';
    else{
      packet={settings:trial.settings,facts,...(credit?.checked&&offer?{choice:offer.ref}:{}),
        ...(trial.delivery?{layout:trial.delivery.layout}:{}),
        ...(kinds==='rules'?{solution,...(get('keep-piece')?.checked&&{production:info.origin.piece})}:{}),replace:!!(replace.checked&&changed.length),wire:!!wire?.checked};
      save.disabled=false;
    }
  }
  for(const node of [share,wire,replace,credit,get('single'),get('keep-piece')])if(node)node.onchange=()=>{
    if(node!==replace&&node!==credit&&node!==get('single')&&node!==get('keep-piece'))replace.checked=false;
    dirty=true;
    review();
  };
  save.onclick=async()=>{
    if(!packet||saving)return;
    const text=JSON.stringify(packet);
    if(retry?.text!==text)retry={text,request:requestId()};
    saving=true;
    get('shell').disabled=true;
    notice.textContent='Saving a private assignment…';
    try{
      const {request}=retry;
      const response=await fetch(location.pathname,{method:'POST',redirect:'error',
        body:new URLSearchParams({data:JSON.stringify({...packet,request})}),
        headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
      const record=await response.json();
      if(!response.ok)throw new Error(typeof record?.error==='string'?record.error:'Check the assignment and try again.');
      if(record?.request!==request||typeof record.id!=='string'||record.id===info.id||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(record.id))throw new Error('No matching receipt. Try again to check for this save.');
      dirty=false;
      const link=visitAssignment(root,info,record,notice,'Open assignment');
      if(link){
        saving=false;
        get('shell').disabled=false;
        save.disabled=true;
        link.focus({preventScroll:true});
      }
    }catch(error){
      notice.textContent=error instanceof TypeError||error.name==='SyntaxError'||error.name==='TimeoutError'?
        'Could not confirm the save. Try again with the same settings.':error.message;
      saving=false;
      get('shell').disabled=false;
      save.focus({preventScroll:true});
    }
  };
  window.addEventListener('beforeunload',event=>{
    if(dirty||crew.dirty()||edit.dirty()){event.preventDefault();event.returnValue=true;}
  });
  window.addEventListener('pageshow',event=>{
    if(event.persisted){saving=false;get('shell').disabled=false;review();}
  });
  return {
    review,
    crew,edit,busy:()=>saving||crew.busy()||edit.busy(),
    changed(){dirty=true;},
    reset(){
      if(share)share.checked=false;
      if(wire)wire.checked=true;
      dirty=false;
    }
  };
}
