import {preciseControls,preciseEdited} from './precise-client.mjs';

export function reviewLeads(root,path,request,issue){
  const form=root.querySelector('[data-lr]');
  if(!form)return;
  const el=(key,node=form)=>node.querySelector('[data-lr-'+key+']');
  const ask=el('question'),preview=el('preview'),save=el('save'),accept=el('accept'),error=el('error');
  form.onsubmit=event=>event.preventDefault();
  if(!ask)return;
  const compare=el('compare');
  const task=el('task'),alternatives=preciseControls(form,task,update);
  const groups=[...form.querySelectorAll('[data-lr-group]')].map(section=>({
    fill:el('fill',section),items:[...section.querySelectorAll('[data-lr-row]')].map(row=>({
      menu:el('choice',row),text:el('text',row),claim:el('claim',row)
    }))
  })).filter(g=>g.fill);
  const fields=groups.flatMap(g=>g.items);
  const choices=list=>list.filter(f=>f.menu.value);
  const take=()=>choices(fields).map(f=>f.menu.value);
  let draft,busy=false,attempt,leaving=false;
  window.addEventListener('beforeunload',event=>{
    if(!leaving&&(compare.checked||task.value||preciseEdited(form)||ask.value!==ask.defaultValue||fields.some(f=>f.menu.value))){
      event.preventDefault();
      event.returnValue=true;
    }
  });
  function update(){
    draft=null;
    el('review').hidden=true;
    el('cards').replaceChildren();
    accept.checked=false;save.disabled=true;error.textContent='';
    for(const {fill,items} of groups){
      const full=choices(items).length===items.length;
      fill.textContent=full?'Clear group':'Choose first details';
      fill.setAttribute('aria-label',fill.textContent+' · '+fill.closest('section').querySelector('h2').textContent);
      for(const {menu,text,claim} of items){
        claim.hidden=!(menu.value?menu.selectedOptions[0]:menu.options[1]).hasAttribute('data-claim');
        text.textContent=menu.value?menu.selectedOptions[0].dataset.value:'Available · '+menu.options[1].dataset.value;
      }
    }
    const size=take().length;
    const count=groups.filter(g=>choices(g.items).length).length;
    el('count').textContent=size+' selected · '+count+(count===1?' lead':' leads');
    el('clear').disabled=!size;
    el('all').disabled=size===fields.length;
    const {valid}=alternatives();
    preview.disabled=busy||!size||!ask.value.trim()||!valid;
  }
  function select(list,clear){
    for(const {menu} of list)if(clear||!menu.value)menu.selectedIndex=clear?0:1;
    update();
  }
  el('jump').onclick=()=>{ask.focus({preventScroll:true});el('ask').scrollIntoView({block:'start'});};
  for(const {fill,items} of groups)fill.onclick=()=>select(items,choices(items).length===items.length);
  el('all').onclick=()=>select(fields,false);
  el('clear').onclick=()=>select(fields,true);
  for(const {menu} of fields)menu.onchange=update;
  ask.oninput=update;
  compare.onchange=update;
  const copy=el('copy'),original=el('original').textContent;
  let previous;
  function caption(){
    copy.textContent=previous===undefined?'Use as the shared question':'Restore my question';
  }
  copy.onclick=()=>{
    if(previous===undefined){
      if(original.length>ask.maxLength){
        error.textContent='Copy just the part of the original brief that belongs in this question.';
        return;
      }
      previous=ask.value;
      ask.value=original;
    }else{
      ask.value=previous;
      previous=undefined;
    }
    caption();
    update();
    ask.focus();
  };
  ask.addEventListener('input',()=>{previous=undefined;caption();});
  const canSave=()=>{save.disabled=busy||!draft||draft.guests.length>0&&!accept.checked;};
  accept.onchange=canSave;
  const endpoint=path+'/lineups';
  function lock(pending){
    busy=pending;form.inert=pending;
    if(pending)error.textContent='';
  }
  function failed(e){
    leaving=false;lock(false);canSave();issue(error,e);error.scrollIntoView({block:'center'});
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    if(busy||preview.disabled)return;
    update();
    if(preview.disabled)return;
    lock(true);
    const options=alternatives().selection.need;
    const input={crew:form.dataset.lr,question:ask.value,take:take(),...(options&&{options}),...(compare.checked&&{compare:true})};
    try{
      const view=await request(endpoint,{kind:'heads-preview',input});
      if(!view?.stamp||!Array.isArray(view.guests)||!view.steps?.length||
        view.steps.reduce((n,t)=>n+t.count,0)!==input.take.length)throw new Error('Check the requests again.');
      const {stamp,guests,steps}=view;
      if(compare.checked&&!view.compare?.length)throw new Error('Preview the comparisons again.');
      const cards=[...steps,...(view.compare??[])];
      draft={kind:'heads-save',input,stamp,guests};
      el('cards').replaceChildren(...cards.map(({recipient,guest,role,question,count,reads},i)=>{
        const card=document.createElement('article'),title=document.createElement('b'),body=document.createElement('p');
        const tag=reads?'Compare recommendations':count+(count===1?' detail':' details');
        title.textContent=(i+1)+' · '+recipient+((guest||guests.includes(role))?' · Guest':'')+' · '+tag;
        if(reads)question='Wait for\n'+reads.join('\n')+'\n\nShared question and assignment\n'+question;
        body.dir='auto';body.textContent=question;
        card.append(title,body);
        return card;
      }));
      el('extra').hidden=!guests.length;
      el('review').hidden=false;
      el('total').textContent=cards.length+(cards.length===1?' request':' requests')+' to review';
      lock(false);canSave();el('total').focus();
    }catch(e){failed(e);}
  };
  save.onclick=async()=>{
    if(busy||save.disabled||!draft)return;
    lock(true);
    const key=JSON.stringify(draft);
    if(attempt?.key!==key)attempt={key,id:crypto.randomUUID()};
    try{
      const result=await request(endpoint,{...draft,request:attempt.id});
      if(result?.request!==attempt.id||typeof result.id!=='string'||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(result.id))
        throw new Error('Missing lineup receipt. Retry to open the same review.');
      leaving=true;
      location.assign(endpoint+'?room='+result.id+(draft.input.compare?'#linked':''));
    }catch(e){failed(e);}
  };
  window.addEventListener('pageshow',e=>{
    if(!e.persisted)return;
    if(leaving)form.reset();
    previous=undefined;caption();leaving=false;lock(false);update();
  });
  update();
}
