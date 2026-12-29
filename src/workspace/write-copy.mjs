import {cardPreview} from './card-preview.mjs';

export function writeCopy(root,request){
  const refresh=cardPreview(root);
  const desk=root.querySelector('[data-desk]');
  if(!desk)return;
  const form=desk.querySelector('form[data-write]');
  const group=desk.querySelector('[data-desk-run]');
  const notice=desk.querySelector('[data-inserted]');
  const detach=desk.querySelector('[data-detach]');
  const problem=form.querySelector('[data-write-error]');
  const picks=new Map(),backups=new Map();
  const sheets=[...form.querySelectorAll('[data-sheet-role]')];
  const prior=form.querySelector('[data-sheet-credits]');
  const next=root.querySelector('[data-next-missing]');
  const progress=root.querySelector('[data-progress]');
  const required=[...form.querySelectorAll('[required]')];
  const details=sheets.flatMap(panel=>[...panel.querySelectorAll('textarea')]);
  const missing=()=>{
    const blank=required.filter(node=>!node.value.trim());
    if(details.length&&!details.some(node=>node.value.trim()))blank.push(details[0]);
    return blank;
  };
  function focusMissing(node){
    const panel=node.closest('[data-sheet-role]');
    if(panel)panel.open=true;
    node.focus();
  }
  let dirty=false;
  function update(changed=true){
    dirty||=changed;
    refresh?.();
    const count=missing().length;
    next.hidden=!count;
    for(const panel of sheets){
      const items=[...panel.querySelectorAll('textarea')];
      panel.querySelector('[data-sheet-count]').textContent=items.filter(v=>v.value.trim()).length+' / '+items.length+' written';
    }
    progress.textContent=sheets.length?(count?'Needed · '+missing().map(node=>node===details[0]?'one specialist detail':'title').join(' and '):
      'Ready · '+details.filter(node=>node.value.trim()).length+' details filled'):(required.length-count)+' / '+required.length+' required fields filled';
  }
  next.addEventListener('click',()=>{const node=missing()[0];if(node)focusMissing(node);});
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
  function reveal(key){
    focusMissing(field(key));
  }
  const saved=prior?.dataset.sheetCredits??form.querySelector('[data-card-links]')?.dataset.cardLinks;
  if(saved){
    for(const [key,source] of Object.entries(JSON.parse(saved)))credit(key,{...source,value:field(key).value});
  }
  if(prior){
    form.querySelector('[data-sheet-expand]').onclick=()=>{for(const panel of sheets)panel.open=true;};
    form.querySelector('[data-sheet-fold]').onclick=()=>{for(const panel of sheets)panel.open=false;};
  }
  function credit(key,role){
    if(role)picks.set(key,role);
    else picks.delete(key);
    caption(key).textContent=role?'From '+role.name:'';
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
    const role=btn.closest('[data-proposal]').dataset;
    credit(key,{name:role.specialist,id:role.proposal,value:btn.dataset.value});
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
      if(insert(button,false))reveal(button.dataset.offer);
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
      if(first)reveal(first);
      else notice.scrollIntoView({block:'nearest'});
    }
  });
  for(const button of desk.querySelectorAll('button[data-fill],button[data-offer]'))button.disabled=false;
  form.addEventListener('input',event=>{
    const key=event.target.closest('[data-field]')?.dataset.field;
    if(key)clear(key);
    update();
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(form.hasAttribute('aria-busy'))return;
    const blank=missing()[0];
    if(blank){focusMissing(blank);problem.textContent=blank===details[0]?'Write or insert at least one specialist detail.':'Please complete the required fields.';return;}
    const data=new FormData(form);
    const fields=Object.fromEntries(data);
    for(const node of form.querySelectorAll('input[type=checkbox]'))fields[node.name]=data.getAll(node.name);
    const sources=Object.fromEntries([...picks].filter(([key,role])=>fields[key]===role.value).map(([key,role])=>[key,role.id]));
    form.setAttribute('aria-busy','true');
    const controls=[...desk.querySelectorAll('input,textarea,button,select')];
    for(const control of controls)control.disabled=true;
    problem.textContent='Saving in this project…';
    try{
      const result=await request(location.pathname,{request:root.dataset.wsId,previous:Number(form.dataset.write),fields,sources});
      dirty=false;
      location.replace(location.pathname.slice(0,location.pathname.lastIndexOf('/')+1)+'output/'+result.id);
    }catch(error){
      form.removeAttribute('aria-busy');
      for(const control of controls)control.disabled=false;
      problem.textContent=error.message||'Check your connection and try again.';
    }
  });
  if(prior){
    // A touch can arrive before module dependencies and credits are ready.
    for(const button of form.querySelectorAll('[data-sheet-expand],[data-sheet-fold],button[type=submit]'))button.disabled=false;
  }
}
