import {menuHints} from '../workspace/menu-hints.mjs';

export function newRequest(){
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=bytes[6]&15|64;
  bytes[8]=bytes[8]&63|128;
  return Array.from(bytes,(b,i)=>([4,6,8,10].includes(i)?'-':'')+b.toString(16).padStart(2,'0')).join('');
}
export function briefCrew(form){
  if(!form)return;
  const menus=JSON.parse(form.dataset.lkBrief??form.dataset.lsBrief??form.dataset.lsCameraBrief);
  const items=menus.map(item=>({...item,input:form.elements.namedItem('keep-'+item.key)}));
  const limit=Number(form.dataset.limit);
  const hints=form.querySelector('[data-hints]');
  const tally=form.querySelector('[data-lk-kept],[data-ls-kept],[data-ls-camera-kept]');
  const prompt=form.elements.namedItem('brief');
  const submit=form.querySelector('[type=submit]');
  function refresh(){
    const used=items.filter(item=>item.input.value).length;
    tally.textContent=String(used);
    submit.disabled=used>limit;
    hints.replaceChildren();
    const picks=menuHints(prompt.value,items);
    if(!picks.length&&used<limit)return;
    const title=document.createElement('p');
    title.textContent=used>limit?'Release a setting before you save.':
      used===limit?'All fixed settings are in use.':'Choose a match to keep it. Choose it again to let the team decide.';
    hints.append(title);
    for(const {input,label,value} of picks){
      const btn=document.createElement('button');
      btn.type='button';
      btn.className='quiet';
      const active=input.value===value;
      btn.textContent=(active?'Kept · ':input.value?'Replace '+input.value+' with ':'Keep ')+label+' · '+value;
      btn.disabled=used>=limit&&!input.value;
      btn.setAttribute('aria-pressed',String(active));
      btn.onclick=()=>{
        const i=[...hints.querySelectorAll('button')].indexOf(btn);
        input.value=active?'':value;
        change();
        hints.querySelectorAll('button')[i]?.focus({preventScroll:true});
      };
      hints.append(btn);
    }
  }
  function change(){
    form.elements.namedItem('request').value=newRequest();
    prompt.setCustomValidity('');
    refresh();
  }
  prompt.oninput=change;
  for(const {input} of items)input.onchange=change;
  form.addEventListener('submit',event=>{
    if(!prompt.value.trim()){
      event.preventDefault();
      prompt.setCustomValidity('Describe what you want to see.');
      prompt.reportValidity();
    }
  });
  refresh();
  return change;
}
