import {compareReplies} from './compare-client.mjs';
import {stepBrief} from './step-brief.mjs';

export function pairControls(root,choices,refresh,jump){
  const all=key=>[...root.querySelectorAll('[data-rc-'+key+']')];
  const byKey=new Map(choices.map(input=>[input.value,input]));
  const pairs=all('pair').map(button=>{
    const inputs=[byKey.get(button.dataset.rcPair),byKey.get(button.dataset.companion)];
    button.onclick=()=>{
      const next=!inputs.every(input=>input.checked);
      for(const input of inputs)input.checked=next;
      refresh();
    };
    return {button,inputs};
  });
  const tests=all('test').map(button=>{
    const input=byKey.get(button.dataset.rcTest);
    button.onclick=()=>{
      input.checked=!input.checked;
      refresh();
    };
    return {button,input};
  });
  const capacity=all('capacity'),next=all('next');
  for(const button of next)button.onclick=jump;
  return picked=>{
    const left=6-picked.length;
    for(const {button,inputs} of pairs){
      const count=inputs.filter(input=>input.checked).length;
      button.disabled=left<2-count;
      button.setAttribute('aria-pressed',count===2?'true':count===1?'mixed':'false');
      button.textContent=count===2?'Remove pick and reason':count===1?'Select other field':'Select pick and reason';
      button.setAttribute('aria-label',button.textContent+' · '+button.dataset.label);
    }
    for(const {button,input} of tests){
      button.disabled=!input.checked&&!left;
      button.setAttribute('aria-pressed',String(input.checked));
      button.textContent=input.checked?'Remove test':'Select test';
      button.setAttribute('aria-label',button.textContent+' · '+button.dataset.label);
    }
    for(const line of capacity)line.textContent=picked.length+' of 6 selected · '+(left<2?'Free two slots to add a new pair.':'Each pair includes the recommendation and reason.');
    for(const button of next)button.disabled=!picked.length;
  };
}

export function combineReplies({root,path,element,button,filter,clean,request,issue}){
  const form=root.querySelector('[data-rc-form]');
  if(!form)return;
  const el=(key,node=form)=>node.querySelector('[data-rc-'+key+']');
  const all=(key,node=form)=>[...node.querySelectorAll('[data-rc-'+key+']')];
  const choices=all('check'),drafts=all('draft'),groups=all('group'),slots=all('slot');
  const search=el('search'),save=el('save'),to=el('to'),brief=el('brief'),error=el('error');
  const selected=()=>choices.filter(input=>input.checked);
  const compare=compareReplies({root,path,element,request,issue,selected});
  let sending=false,saved=false;
  const jump=node=>{node.focus({preventScroll:true});node.scrollIntoView({block:'start'});};
  const index=drafts.map(node=>[node,clean(node.closest('section').querySelector('h3').textContent+' '+node.textContent)]);
  function showFocus(){
    const text=to.selectedOptions[0]?.dataset.lbText;
    const node=el('step-note');
    node.hidden=!text;
    node.textContent=text?'Added to this request · '+text:'';
    const excess=stepBrief(brief.value.trim(),text).length-brief.maxLength;
    brief.setCustomValidity(excess>0?'Shorten the request by '+excess+' characters for this direction.':'');
  }
  brief.addEventListener('input',showFocus);
  const original=new Set(),directions=new Set();
  let searching=false;
  function show(){
    const words=filter(search.value),typing=!!search.value.trim();
    if(typing&&!searching)for(const node of drafts)if(node.open)original.add(node);
    for(const [node,terms] of index){
      node.hidden=!words(terms);
      node.open=typing?!node.hidden:original.has(node);
    }
    for(const section of groups)section.hidden=all('draft',section).every(d=>d.hidden);
    if(!typing)original.clear();
    searching=typing;
    const count=drafts.filter(d=>!d.hidden).length;
    el('found').textContent=count?count+' of '+drafts.length+' shown':'No matches. Try a shorter phrase.';
  }
  const showPairs=pairControls(root,choices,refresh,()=>jump(to));
  function refresh(){
    const picked=selected();
    showPairs(picked);
    for(const input of directions)if(!input.checked)directions.delete(input);
    const end=Math.max(0,...picked.map(input=>Number(input.dataset.rcCheck)));
    for(const option of slots){
      option.disabled=Number(option.dataset.rcSlot)<=end;
      if(option.disabled&&option.selected)to.value='';
    }
    for(const input of choices)input.disabled=!input.checked&&picked.length>=6;
    for(const node of drafts){
      const n=all('check',node).filter(input=>input.checked).length;
      el('hits',node).textContent=n?' · '+n+' selected':'';
      const old=el('up',node);
      if(!n){old?.remove();continue;}
      if(!old){
        const review=button('Review handoff ↑',()=>jump(to));
        review.dataset.rcUp='';
        node.append(review);
      }
    }
    el('summary').textContent=picked.length+' of 6 fields selected';
    el('chosen').replaceChildren(...picked.map(input=>{
      const item=element('li','','ws-pre');
      const line=element('span',input.dataset.wsLine);
      item.append(line);
      if(input.dataset.rcDirection){
        const toggle=button('Use as my direction',()=>{
          if(directions.has(input))directions.delete(input);
          else directions.add(input);
          display();
        });
        toggle.dataset.rcDirect='';
        function display(){
          const on=directions.has(input);
          toggle.setAttribute('aria-pressed',String(on));
          line.textContent=on?input.dataset.rcDirection:input.dataset.wsLine;
        }
        display();
        item.append(toggle);
      }
      item.append(button('Remove',()=>{
        input.checked=false;refresh();jump(el('clear').disabled?to:el('clear'));
      }));
      return item;
    }));
    showFocus();
    save.disabled=!picked.length;
    compare();
    el('clear').disabled=!picked.length;
  }
  el('jump').onclick=()=>jump(search);
  el('clear').onclick=()=>{for(const input of selected())input.checked=false;refresh();search.focus();};
  search.oninput=show;
  search.onkeydown=event=>{if(event.key==='Enter')event.preventDefault();};
  form.addEventListener('change',refresh);
  show();refresh();
  form.onsubmit=async event=>{
    event.preventDefault();
    if(sending||save.disabled)return;
    const {rcSheet:sheet,rcWorkflow:workflow,rcForm:lineup}=form.dataset;
    const origin=sheet?{sheet,workflow,directions:selected().filter(input=>directions.has(input)).map(input=>input.value)}:{lineup};
    const body={...origin,request:root.dataset.wsId,to:to.value,
      brief:brief.value,take:selected().map(input=>input.value)};
    sending=true;
    form.inert=true;
    for(const section of all('options',root))section.inert=true;
    error.textContent='';
    try{
      const result=await request(path+'/combine',body);
      saved=true;
      location.assign(path+'/'+result.id);
    }catch(failure){
      form.inert=false;
      for(const section of all('options',root))section.inert=false;
      sending=false;
      issue(error,failure);
      error.scrollIntoView({block:'nearest'});
    }
  };
  window.addEventListener('beforeunload',event=>{
    if(!saved&&(selected().length||brief.value||to.value)){event.preventDefault();event.returnValue=true;}
  });
  window.addEventListener('pageshow',event=>{if(event.persisted&&saved)location.reload();});
}
