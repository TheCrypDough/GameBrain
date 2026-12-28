const root=document.querySelector('[data-vt]');
if(root){
  const field=root.querySelector('[data-vt-source]'),form=field.form;
  const source=JSON.parse(field.value);
  const picks=[...root.querySelectorAll('[data-vt-choice]')];
  const lines=[...root.querySelectorAll('[data-vt-credit]')];
  const current=new Map();
  for(const el of lines){
    const {vtCredit:token}=el.dataset;
    if(source.keys.includes(token))current.set(el.dataset.control,token);
  }
  const control=key=>form.elements.namedItem(key);
  const original=new Map([...form.querySelectorAll('select')].map(el=>[el.name,el.value]));
  function refresh(){
    source.keys=[...current.values()];
    field.value=JSON.stringify(source);
    for(const b of picks)b.setAttribute('aria-pressed',current.get(b.dataset.control)===b.dataset.token);
    for(const line of lines)line.hidden=!source.keys.includes(line.dataset.vtCredit);
    root.querySelector('[data-vt-credits]').hidden=!current.size;
    const clear=root.querySelector('[data-vt-clear]');
    if(clear)clear.disabled=!current.size;
    root.querySelector('[data-vt-count]').textContent=current.size?
      current.size+' setting'+(current.size===1?'':'s')+' credited':'No settings credited';
  }
  function apply(button,toggle){
    const {control:key,token,option}=button.dataset;
    if(toggle&&current.get(key)===token){
      current.delete(key);control(key).value=original.get(key);
    }else{
      if(!current.has(key))original.set(key,control(key).value);
      current.set(key,token);control(key).value=option;
    }
  }
  root.addEventListener('click',event=>{
    const one=event.target.closest('[data-vt-choice]'),all=event.target.closest('[data-vt-all]');
    if(one)apply(one,true);
    else if(all)for(const button of all.closest('[data-vt-run]').querySelectorAll('[data-vt-choice]'))apply(button,false);
    else if(event.target.closest('[data-vt-clear]'))current.clear();
    else return;
    refresh();
  });
  form.addEventListener('change',event=>{
    if(!event.target.matches('select'))return;
    original.set(event.target.name,event.target.value);
    if(current.delete(event.target.name))refresh();
  });
  refresh();
}

// This screen has independent forms. Saving one must not silently lose
// unsent work in another. Compare locally, without persisting drafts.
const forms=[...document.querySelectorAll('[data-visitor] form')];
const values=form=>new URLSearchParams(new FormData(form)).toString();
const initial=new Map(forms.map(form=>[form,values(form)]));
let submitting;
for(const form of forms)form.addEventListener('submit',()=>{submitting=form;});
window.addEventListener('pageshow',()=>{submitting=null;});
window.addEventListener('beforeunload',event=>{
  const dirty=forms.some(form=>form!==submitting&&values(form)!==initial.get(form));
  submitting=null;
  if(dirty){event.preventDefault();event.returnValue=true;}
});
