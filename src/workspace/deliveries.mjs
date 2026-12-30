function download(type,section,chosen){
  const rows=chosen.map(item=>JSON.parse(item.dataset.piece));
  const title=section.dataset.replies;
  const version=Number(section.dataset.number);
  const value=type==='text'?
    [title+' · Workflow '+version,'Crew proposals · for review',...chosen.map((node,i)=>{
      const lines=[...node.closest('[data-delivery]').querySelectorAll(':scope > dl>div')];
      return [rows[i].role,...lines.map(el=>el.firstElementChild.textContent+' · '+el.querySelector('dd').textContent)].join('\n');
    })].join('\n\n')+'\n':
    JSON.stringify({format:'gamebrain-crew',edition:1,title,version,status:'proposed',contributions:rows},null,2)+'\n';
  const mime=type==='text'?'text/plain':'application/json';
  saveText(value,mime,'GameBrain-workflow-'+version+(type==='text'?'.txt':'.json'));
}

export function saveText(value,mime,name){
  const url=URL.createObjectURL(new Blob([value],{type:mime+';charset=utf-8'}));
  const a=document.createElement('a');
  a.download=name;
  a.href=url;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

const selected=section=>[...section.querySelectorAll('[data-piece]:checked')];
function focusKey(element){
  const thread=element.closest('[data-thread]')?.dataset.thread;
  const task=element.closest('[data-task]')?.dataset.task;
  const action=element.dataset.scSource||element.dataset.export||element.getAttribute('href')||
    (element.closest('[data-draft-words]')?'wording-'+element.localName:
      element.closest('[data-received]')?'received':element.localName);
  return JSON.stringify([thread,task,action]);
}

export function reviewDeliveries(root){
  const decision=root.querySelector('[data-ws-decision]');
  if(!decision)return;
  const result=decision.elements.result;
  function update(section){
    const count=selected(section).length;
    const label=section.querySelector('[data-selected]');
    if(label)label.textContent=count+' selected';
    for(const b of section.querySelectorAll('[data-export],[data-request-review]'))b.disabled=!count;
  }
  root.addEventListener('change',event=>{
    if(event.target.matches('[data-piece]'))update(event.target.closest('[data-replies]'));
  });
  root.addEventListener('click',async event=>{
    const section=event.target.closest('[data-replies]');
    if(!section)return;
    const save=event.target.closest('[data-export]');
    if(save){
      const pieces=selected(section);
      if(pieces.length)download(save.dataset.export,section,pieces);
      return;
    }
    const item=event.target.closest('[data-material]');
    if(item){
      const {shape,fields}=JSON.parse(item.closest('[data-delivery]').querySelector('[data-piece]').dataset.piece);
      if(shape==='draftRequest')saveText(fields.material,'text/plain','GameBrain-draft-'+section.dataset.number+'.txt');
      return;
    }
    const use=event.target.closest('[data-append]');
    if(use){
      const task=use.closest('[data-delivery]');
      const {role,fields,shape}=JSON.parse(task.querySelector('[data-piece]').dataset.piece);
      const draft=shape==='draftRequest'?fields.material:Object.entries(fields).filter(([k])=>!['check','handoff'].includes(k)).map(([,v])=>v).join('\n');
      const next=[result.value.trimEnd(),role+' · proposal\n'+draft].filter(Boolean).join('\n\n');
      const problem=section.querySelector('[data-export-error]');
      if(next.length>result.maxLength){
        problem.textContent='There isn’t enough space in the note. Select a shorter passage from the draft.';
        problem.scrollIntoView({block:'center'});
        return;
      }
      problem.textContent='';
      result.value=next;
      result.dispatchEvent(new Event('input',{bubbles:true}));
      result.focus();
      return;
    }
    const reload=event.target.closest('[data-reload]');
    if(!reload)return;
    event.preventDefault();
    if(reload.hasAttribute('aria-busy'))return;
    const signal=section.querySelector('[data-notice]');
    signal.textContent='Checking for replies…';
    reload.setAttribute('aria-busy','true');
    try{
      const response=await fetch(location.pathname,{redirect:'error',cache:'no-store'});
      if(!response.ok)throw new Error();
      const html=new DOMParser().parseFromString(await response.text(),'text/html');
      const next=html.querySelector('main [data-replies]');
      if(!next||next.dataset.number!==section.dataset.number)throw new Error();
      const checked=new Set(selected(section).map(input=>input.dataset.piece+' '+input.closest('li').dataset.delivery));
      const closed=new Set([...section.querySelectorAll('[data-thread]:not([open])')].map(node=>node.dataset.thread));
      for(const el of next.querySelectorAll('[data-thread]'))if(closed.has(el.dataset.thread))el.open=false;
      for(const input of next.querySelectorAll('[data-piece]')){
        if(checked.delete(input.dataset.piece+' '+input.closest('li').dataset.delivery))input.checked=true;
      }
      if(checked.size){
        signal.textContent='A selected reply is no longer visible. Save or deselect it before refreshing.';
        return;
      }
      update(next);
      const active=document.activeElement;
      const key=section.contains(active)?focusKey(active):null;
      for(const details of section.querySelectorAll('[data-task] details[open]')){
        const task=details.closest('[data-task]').dataset.task;
        const copy=[...next.querySelectorAll('[data-task]')].find(node=>node.dataset.task===task);
        const words=details.matches('[data-draft-words]');
        const summary=copy?.querySelector(words?'[data-draft-words]':
          details.matches('[data-received]')?'[data-received]':'details:not([data-received],[data-draft-words])');
        if(!summary)continue;
        if(words){
          const stamp=details.closest('[data-task]').querySelector('[data-piece]').dataset.stamp;
          if(copy.querySelector('[data-piece]').dataset.stamp!==stamp)continue;
          const select=summary.querySelector('[data-draft-phrase]');
          if(select){
            select.value=details.querySelector('[data-draft-phrase]')?.value??'';
            summary.querySelector('[data-draft-exclude]').disabled=!select.value;
          }
        }
        summary.open=true;
      }
      section.replaceWith(next);
      if(key){
        const target=[...next.querySelectorAll('button:enabled,input,a,summary,select')].find(el=>focusKey(el)===key);
        (target||next.querySelector('[data-reload]')).focus({preventScroll:true});
      }
      next.querySelector('[data-notice]').textContent='Replies updated. Your decision stays as you left it.';
    }catch{
      signal.textContent='Could not refresh. Check your connection and Studio sign-in.';
    }finally{reload.removeAttribute('aria-busy');}
  });
}
