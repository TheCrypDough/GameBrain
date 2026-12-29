import {pairControls} from './collect-client.mjs';
import {preciseControls,preciseEdited} from './precise-client.mjs';
import {roleSearch} from '../crew-search.mjs';

export function crewDeskClient({panel,path,key,request,button,element,issue}){
  const get=k=>panel.querySelector('[data-bd-'+k+']');
  const list=k=>[...panel.querySelectorAll('[data-bd-'+k+']')];
  const form=get('form'),lines=get('lines'),submit=get('preview'),save=get('save'),question=get('question');
  const add=get('add'),to=get('to'),target=get('target'),alert=get('error'),invite=get('invite');
  const search=get('search'),filter=get('filter'),all=get('all'),heads=list('head'),picks=list('pick');
  const groups=list('group').map(group=>({group,tasks:[...group.querySelectorAll('[data-bd-task]')].map(node=>({
    node,fields:group.dataset.bdGroup+' '+node.textContent,mark:getMark(node),items:[...node.querySelectorAll('[data-bd-pick]')]
  }))}));
  const selected=()=>picks.filter(p=>p.checked);
  const showPairs=pairControls(panel,picks,update,()=>{
    to.focus({preventScroll:true});
    form.scrollIntoView({block:'start'});
  });
  const choosing=()=>to.value==='meeting';
  const answer=preciseControls(panel,get('wish'),invalidate);
  const url=path+'/lineups';
  let counter=0,proposal,busy=false,custom=false,saved=false;
  function getMark(node){return node.querySelector('[data-bd-mark]');}
  function show(){
    const matches=roleSearch(search.value),mode=filter.value;
    let any=false;
    for(const {group,tasks} of groups){
      let visible=0;
      for(const {node,items,fields} of tasks){
        const included=mode==='all'||mode==='replies'&&items.length||mode==='check'&&node.hasAttribute('data-alert')||
          mode==='fresh'&&node.dataset.state==='unstarted';
        node.hidden=!included||!matches(fields);
        if(!node.hidden)visible++;
      }
      group.hidden=!visible;
      if(visible)any=true;
      group.open=!!(visible&&(mode!=='all'||search.value.trim()));
    }
    get('empty').hidden=any;
  }
  function canSave(){
    save.disabled=busy||!proposal||proposal.question.length>proposal.limit||!!proposal.guests.length&&!add.checked;
  }
  function invalidate(){
    counter++;
    proposal=null;
    get('result').hidden=true;
    save.disabled=true;
    add.checked=false;
    alert.textContent='';
    const used=heads.filter(h=>h.checked);
    submit.textContent='Preview brief →';
    get('kind').hidden=choosing();
    const {valid}=answer(!choosing());
    submit.disabled=busy||!valid||!selected().length||!question.value.trim()||
      choosing()&&!all.checked&&(used.length<1||used.length>3);
    invite.hidden=get('heads').hidden=!choosing();
    get('heads').textContent=all.checked?'All departments':used.length?
      'Departments · '+used.map(node=>node.parentElement.textContent.trim()).join(', '):'Choose at least one department.';
    for(const h of heads)h.disabled=all.checked||!h.checked&&used.length===3;
  }
  function update(){
    const checked=selected();
    showPairs(checked);
    for(const input of picks)input.disabled=!input.checked&&checked.length>=6;
    const total=checked.length;
    get('count').textContent=total?total+' of 6 details selected':'Pick up to six details from the replies.';
    get('jump').textContent=total?'Brief the team · '+total+' selected ↓':'Review selection ↓';
    lines.replaceChildren();
    for(const input of checked){
      const row=element('div');
      const open=button(input.dataset.bdPick,()=>{
        filter.value='all';search.value='';show();
        for(let node=input.parentElement;node!==panel;node=node.parentElement)
          if(node.tagName==='DETAILS')node.open=true;
        input.focus({preventScroll:true});
        input.scrollIntoView({block:'center'});
      });
      const remove=button('×',()=>{input.checked=false;update();(lines.querySelector('button')??to).focus();});
      remove.setAttribute('aria-label','Remove '+input.dataset.bdPick);
      row.append(open,remove);
      lines.append(row);
    }
    for(const {tasks} of groups)for(const {items,mark} of tasks)if(mark){
      const count=items.filter(n=>n.checked).length;
      mark.textContent=count?' · '+count+' selected':'';
    }
    if(!custom){
      const suggested=[...new Set(checked.map(n=>n.dataset.bdBy).filter(Boolean))].slice(0,3);
      for(const h of heads)h.checked=suggested.includes(h.dataset.bdHead);
      if(checked.length&&!suggested.length)invite.open=true;
    }
    invalidate();
  }
  function snapshot(){
    return {crew:panel.dataset.bd,brief:question.value,...answer(!choosing()).selection,to:to.value,take:selected().map(i=>i.value),
      heads:choosing()?(all.checked?'all':heads.filter(h=>h.checked).map(h=>h.dataset.bdHead)):null,
      target:choosing()?target.value||null:null};
  }
  for(const input of picks)input.onchange=update;
  for(const field of heads)field.onchange=()=>{custom=true;invalidate();};
  all.onchange=to.onchange=target.onchange=question.oninput=invalidate;
  add.onchange=canSave;
  search.oninput=filter.onchange=show;
  form.onsubmit=async event=>{
    event.preventDefault();
    if(busy||submit.disabled)return;
    const latest=++counter;
    submit.disabled=true;
    submit.textContent='Preparing…';
    const input=snapshot();
    try{
      const view=await request(url,{kind:'desk-preview',input});
      if(latest!==counter)return;
      if(!view.stamp||!view.question||!view.people?.length||!Array.isArray(view.guests))throw Error('Preview unavailable. Try again.');
      get('title').textContent=view.title+(view.next?' → '+view.next:'');
      get('recipients').textContent=view.people.map(p=>p.name+(p.guest?' (guest)':'')).join(' → ');
      get('message').textContent=view.question;
      get('size').textContent=view.question.length>view.limit?
        'Remove a detail or shorten the question by '+(view.question.length-view.limit)+' characters.':
        view.question.length+' of '+view.limit+' characters';
      add.checked=false;
      add.closest('label').hidden=!view.guests.length;
      proposal={...view,input};
      canSave();
      get('result').hidden=false;
      alert.textContent='';
      get('result').scrollIntoView({block:'nearest'});
    }catch(error){
      if(latest!==counter)return;
      issue(alert,error);
      submit.disabled=false;
    }finally{
      if(latest===counter)submit.textContent='Preview brief →';
    }
  };
  save.onclick=async()=>{
    if(busy||!proposal||save.disabled)return;
    const {input,stamp,guests}=proposal;
    if(JSON.stringify(input)!==JSON.stringify(snapshot())||guests.length&&!add.checked){invalidate();return;}
    busy=true;
    panel.inert=true;
    try{
      const receipt=await request(url,{kind:'desk-save',request:key,input,stamp,guests});
      if(typeof receipt?.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(receipt.id))
        throw Error('No save receipt. Retry this brief to recover it.');
      saved=true;
      location.assign(path+'/'+receipt.id);
    }catch(error){
      busy=false;panel.inert=false;
      issue(alert,error);
    }
  };
  window.addEventListener('beforeunload',event=>{
    if(!saved&&(question.value.trim()||selected().length||preciseEdited(panel))){event.preventDefault();event.returnValue=true;}
  });
  update();
}
