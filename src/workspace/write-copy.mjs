export function writeCopy(root,request){
  const desk=root.querySelector('[data-desk]');
  if(!desk)return;
  const form=desk.querySelector('form[data-write]');
  const group=desk.querySelector('[data-desk-run]');
  const notice=desk.querySelector('[data-inserted]');
  const detach=desk.querySelector('[data-detach]');
  const problem=form.querySelector('[data-write-error]');
  const picks=new Map(),backups=new Map();
  const next=root.querySelector('[data-next-missing]');
  const progress=root.querySelector('[data-progress]');
  const required=[...form.querySelectorAll('[required]')];
  const missing=()=>required.filter(node=>!node.value.trim());
  let dirty=false;
  function update(changed=true){
    dirty||=changed;
    const count=missing().length;
    next.hidden=!count;
    progress.textContent=(required.length-count)+' / '+required.length+' required fields filled';
  }
  next.addEventListener('click',()=>missing()[0]?.focus());
  window.addEventListener('beforeunload',event=>{
    if(!dirty)return;
    event.preventDefault();
    event.returnValue=true;
  });
  update(false);
  const field=key=>form.querySelector('#write-'+key);
  const area=key=>field(key).closest('[data-field]');
  const caption=key=>area(key).querySelector('[data-credit]');
  const undo=key=>area(key).querySelector('[data-revert]');
  function credit(key,role){
    if(role)picks.set(key,role);
    else picks.delete(key);
    caption(key).textContent=role?'From '+role.dataset.specialist:'';
    detach.hidden=!picks.size;
  }
  function clear(key){
    backups.delete(key);
    undo(key).hidden=true;
    credit(key);
  }
  function insert(btn,empty){
    const key=btn.dataset.offer;
    const input=field(key);
    if(!input||empty&&input.value.trim())return false;
    backups.set(key,{value:input.value,source:picks.get(key)});
    undo(key).hidden=false;
    input.value=btn.dataset.value;
    credit(key,btn.closest('[data-proposal]'));
    update();
    return true;
  }
  group?.addEventListener('change',()=>{
    for(const panel of desk.querySelectorAll('[data-desk-group]'))panel.hidden=panel.dataset.deskGroup!==group.value;
    notice.textContent='Showing a different run. Your fields are unchanged.';
  });
  desk.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    if(button===detach){
      for(const key of new Set([...picks.keys(),...backups.keys()]))clear(key);
      problem.textContent='Draft links removed. All fields kept.';
      form.querySelector('[type=submit]').focus();
    }else if(button.dataset.offer){
      if(insert(button,false))field(button.dataset.offer).focus();
    }else if(button.hasAttribute('data-revert')){
      const key=button.closest('[data-field]').dataset.field;
      const last=backups.get(key);
      if(last){
        clear(key);
        field(key).value=last.value;
        credit(key,last.source);
        update();
        field(key).focus();
      }
    }else if(button.dataset.fill){
      let count=0,first;
      const panel=button.closest('[data-desk-group]');
      for(const id of button.dataset.fill.split(',')){
        const row=panel.querySelector('[data-proposal="'+id+'"]');
        for(const btn of row.querySelectorAll('[data-offer]:not([data-exact])')){
          if(insert(btn,true)){count++;first??=btn.dataset.offer;}
        }
      }
      notice.textContent=count?'Filled '+count+' empty fields. Review your draft before saving.':'Your fields were left as written.';
      if(first)field(first).focus();
      else notice.scrollIntoView({block:'nearest'});
    }
  });
  form.addEventListener('input',event=>{
    const key=event.target.closest('[data-field]')?.dataset.field;
    if(key)clear(key);
    update();
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(form.hasAttribute('aria-busy'))return;
    const blank=missing()[0];
    if(blank){blank.focus();problem.textContent='Please complete the required fields.';return;}
    const data=new FormData(form);
    const fields=Object.fromEntries(data);
    for(const node of form.querySelectorAll('input[type=checkbox]'))fields[node.name]=data.getAll(node.name);
    const sources=Object.fromEntries([...picks].filter(([key,role])=>fields[key]===
      role.querySelector('[data-offer="'+key+'"]').dataset.value).map(([key,role])=>[key,role.dataset.proposal]));
    form.setAttribute('aria-busy','true');
    const controls=[...desk.querySelectorAll('input,textarea,button,select')];
    for(const control of controls)control.disabled=true;
    problem.textContent='Saving in this project…';
    try{
      const result=await request(location.pathname,{request:root.dataset.wsId,previous:Number(form.dataset.write),fields,sources});
      dirty=false;
      location.replace(location.pathname.slice(0,-4)+'output/'+result.id);
    }catch(error){
      form.removeAttribute('aria-busy');
      for(const control of controls)control.disabled=false;
      problem.textContent=error.message||'Check your connection and try again.';
    }
  });
}
