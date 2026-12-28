export function producerRoom(root,path,request,issue){
  const form=root.querySelector('[data-pr-form]');
  if(!form)return;
  const el=(key,node=form)=>node.querySelector('[data-pr-'+key+']');
  const send=el('send'),error=el('error');
  const jump=node=>{node.focus({preventScroll:true});node.scrollIntoView({block:'start'});};
  el('jump').onclick=()=>jump(el('heading'));
  const pending=[...form.querySelectorAll('[data-pr-stamp]')];
  const mode=row=>el('method',row)?.value??(el('lead',row)?'ordered':'separate');
  const selected=()=>pending.filter(row=>el('pick',row).checked&&!el('pick',row).disabled);
  function draw(){
    for(const row of pending){
      const separate=mode(row)==='separate';
      if(el('lead',row)){
        el('lead',row).hidden=separate;
        el('ordered',row).hidden=separate;
      }
      el('separate',row).hidden=!separate;
      row.toggleAttribute('data-pr-on',el('pick',row).checked);
    }
    if(!send)return;
    const current=selected();
    const members=current.flatMap(row=>[...row.querySelectorAll('ul li:not([hidden])')]);
    const online=members.filter(n=>n.hasAttribute('data-pr-online'));
    send.disabled=!members.length;
    el('picks').replaceChildren(...current.map(row=>{
      const a=document.createElement('a');
      a.href='#'+row.id;
      a.textContent=row.dataset.prStage+' · '+row.querySelector('strong').textContent;
      return a;
    }));
    el('count').textContent=current.length?current.length+(current.length===1?' step':' steps')+' · '+members.length+(members.length===1?' assignment':' assignments'):'No steps selected';
    el('dest').textContent=online.length?online.length+' assignments use subscriptions. The selected providers will receive these requests and may use your quota.':
      current.length?'Local model assignments only.':'';
    for(const row of current){
      if(!el('check',row)){
        const button=document.createElement('button');
        button.type='button';
        button.dataset.prCheck='';
        button.className='pr-mobile';
        button.onclick=()=>jump(send);
        row.append(button);
      }
      el('check',row).textContent='Review selections ('+current.length+') ↑';
    }
  }
  form.addEventListener('change',draw);
  draw();
  if(!send)return;
  el('return').onclick=()=>jump(send.disabled?el('jump'):send);
  let pendingRequest=false;
  form.onsubmit=async event=>{
    event.preventDefault();
    if(pendingRequest||send.disabled)return;
    const teams=selected().map(row=>({position:Number(row.dataset.prStage),stamp:row.dataset.prStamp,method:mode(row)}));
    if(!teams.length)return;
    pendingRequest=true;
    form.inert=true;
    error.textContent='';
    try{
      await request(path+'/produce',{request:root.dataset.wsId,lineup:form.dataset.prForm,teams});
      location.reload();
    }catch(failure){
      form.inert=false;
      pendingRequest=false;
      issue(error,failure);
      error.scrollIntoView({block:'nearest'});
    }
  };
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
}
