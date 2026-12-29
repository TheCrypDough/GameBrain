import {rehearsal} from './rehearsal-client.mjs';
import {watchProducer} from './pulse-client.mjs';

export function producerRoom(root,path,request,issue){
  const form=root.querySelector('[data-pr-form]');
  if(!form)return;
  rehearsal(root,path,request,issue);
  const el=(key,node=form)=>node.querySelector('[data-pr-'+key+']');
  const send=el('send'),error=el('error');
  const jump=node=>{node.focus({preventScroll:true});node.scrollIntoView({block:'start'});};
  el('jump').onclick=()=>jump(el('heading'));
  const pending=[...form.querySelectorAll('[data-pr-stamp]')];
  const mode=row=>el('method',row)?.value??(el('lead',row)?'ordered':'separate');
  const choice=(row,method=mode(row))=>method==='connected'?row.dataset.prAlternate:row.dataset.prStamp;
  const selected=()=>pending.filter(row=>el('pick',row).checked&&!el('pick',row).disabled);
  function passes(row){
    const source=el('after',row)?.value;
    if(!source)return;
    const fields=[...row.querySelectorAll('[data-pr-field]')].filter(n=>n.value).map(n=>JSON.parse(n.value));
    return {position:Number(source),fields};
  }
  function connect(row,earlier,on){
    const box=el('connect',row);
    if(!box)return '';
    const from=el('after',row),current=from.value;
    box.hidden=!on||(!earlier.length&&!current);
    if(box.hidden)return '';
    const selectedSource=earlier.find(item=>item.dataset.prStage===current);
    const codes=earlier.map(item=>item.dataset.prStage).join('.');
    if(from.dataset.list!==codes){
      from.replaceChildren(new Option('Independently',''));
      for(const item of earlier){
        const title=item.querySelector('strong').textContent;
        from.add(new Option('After '+item.dataset.prStage+' · '+title,item.dataset.prStage));
      }
      if(current&&!selectedSource)from.add(new Option('Step '+current+' · no longer selected',current));
      from.value=current;from.dataset.list=codes;
    }
    const pass=el('pass',row);
    pass.hidden=!current;
    const container=el('fields',row);
    if(container.dataset.source!==current){
      container.replaceChildren();
      if(selectedSource){
        const items=JSON.parse(el('exports',selectedSource).dataset.prExports);
        for(let index=0;index<3;index++){
          const field=document.createElement('select');
          field.dataset.prField='';
          field.setAttribute('aria-label','Pass field '+(index+1)+' from step '+current+' to step '+row.dataset.prStage);
          field.add(new Option(index?'Add another field…':'Choose an answer…',''));
          for(const {role,field:name,author,label} of items)field.add(new Option(author+' · '+label,JSON.stringify({role,field:name})));
          container.append(field);
        }
      }
      container.dataset.source=current;
    }
    if(!current)return '';
    const picks=[...container.querySelectorAll('select')];
    const values=new Set(picks.map(n=>n.value).filter(Boolean));
    picks.forEach((node,index)=>{
      node.hidden=!!index&&!node.value&&!picks[index-1].value;
      for(const option of node.options)option.disabled=option.value!==node.value&&values.has(option.value);
    });
    const problem=!selectedSource?'Select the earlier step again, or choose a different start.':
      !values.size?'Choose at least one answer to send.':'';
    el('problem',row).textContent=problem;
    return problem;
  }
  watchProducer(form,path);
  form.addEventListener('click',async event=>{
    const button=event.target.closest('[data-pr-action]');
    if(!button)return;
    const group=button.closest('[data-pr-batch]');
    if(form.inert)return;
    form.inert=true;
    try{
      await request(path+'/transfers',{action:button.dataset.prAction,batch:group.dataset.prBatch,stamp:group.dataset.prVersion});
      // Remember only control choices, never reply text or a provider receipt.
      const draft=selected().map(row=>({stamp:choice(row),method:mode(row),after:passes(row)}));
      try{history.replaceState({...history.state,prDraft:draft},'');}catch{}
      location.reload();
    }catch(error){
      form.inert=false;issue(el('alert'),error);el('alert').scrollIntoView({block:'nearest'});
    }
  });

  const recommend=el('recommend'),clear=el('clear');
  function selectRoute(){
    if(selected().length)return;
    const steps=JSON.parse(recommend.dataset.prRecommend);
    for(const row of pending)el('pick',row).checked=true;
    draw();
    steps.forEach((after,n)=>{el('after',pending[n+1]).value=after.position;});
    draw();
    for(const [n,after] of steps.entries()){
      const row=pending[n+1];
      const fields=row.querySelectorAll('[data-pr-field]');
      fields.forEach(node=>{node.value='';});
      after.fields.forEach((entry,i)=>{fields[i].value=JSON.stringify(entry);});
    }
    draw();
    if(!steps.every((after,n)=>JSON.stringify(passes(pending[n+1]))===JSON.stringify(after))){
      clear.onclick();
      el('alert').textContent='These fields changed. Choose the teams and answers again.';
    }
  }
  if(recommend){
    recommend.onclick=()=>{selectRoute();jump(clear.hidden?recommend:clear);};
    clear.onclick=()=>{
      for(const row of pending){
        el('pick',row).checked=false;
        if(el('after',row))el('after',row).value='';
      }
      draw();
      recommend.focus();
    };
  }
  const inner=el('inner');
  const connectable=rows=>rows.filter(row=>row.dataset.prAlternate&&mode(row)!=='separate');
  if(inner){
    const change=method=>{
      for(const row of connectable(selected()))el('method',row).value=method;
      draw();
      el(el('apply').hidden?'revert':'apply').focus({preventScroll:true});
    };
    el('apply').onclick=()=>change('connected');
    el('revert').onclick=()=>change('ordered');
  }
  function draw(){
    for(const row of pending){
      const separate=mode(row)==='separate';
      if(el('lead',row)){
        el('lead',row).hidden=separate;
        const named=mode(row)==='connected';
        el('ordered',row).hidden=separate||named;
        if(row.dataset.prAlternate){
          el('specific',row).hidden=!named;
          el('flow',row).textContent=named?'Selected specialist handoffs':'Preview specialist handoffs';
        }
      }
      el('separate',row).hidden=!separate;
      row.toggleAttribute('data-pr-on',el('pick',row).checked);
    }
    if(!send)return;
    const current=selected();
    if(recommend){recommend.hidden=!!current.length;clear.hidden=!current.length;}
    if(inner){
      const teams=connectable(current);
      const active=teams.filter(row=>mode(row)==='connected');
      const count=active.reduce((n,row)=>n+Number(el('handoffs',row).dataset.prFieldsTotal),0);
      inner.hidden=!teams.length;
      el('inventory').textContent=active.length?count+' named fields across '+active.length+' of '+teams.length+
        ' eligible '+(teams.length===1?'team.':'teams.'):
        'Pass named fields inside the selected teams. Preview the recipients in each assignment.';
      el('apply').hidden=teams.length===active.length;
      el('revert').hidden=!active.length;
    }
    const problems=pending.map(row=>connect(row,
      current.filter(source=>Number(source.dataset.prStage)<Number(row.dataset.prStage)),current.includes(row))).filter(Boolean);
    const summaries=current.filter(row=>passes(row)).map(row=>{
      const from=passes(row).position;
      const picks=[...row.querySelectorAll('[data-pr-field]')].filter(n=>n.value);
      const items=[];
      let previous;
      for(const pick of picks){
        const [name,...parts]=pick.selectedOptions[0].textContent.split(' · ');
        items.push((previous===name?'':name+' · ')+parts.join(' · '));
        previous=name;
      }
      return 'Step '+from+' → '+row.dataset.prStage+' · '+items.join(', ');
    });
    el('linked').textContent=problems.length?'Finish the highlighted handoffs below.':
      summaries.length?'Each receiving team gets the chosen answers in its request.\n'+summaries.join('\n'):'';
    const members=current.flatMap(row=>[...row.querySelectorAll('.pr-members li:not([hidden])')]);
    const online=members.filter(n=>n.hasAttribute('data-pr-online'));
    send.disabled=!members.length||!!problems.length;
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
        button.onclick=()=>jump(send.disabled?el('jump'):send);
        row.append(button);
      }
      el('check',row).textContent='Review selections ('+current.length+') ↑';
    }
  }
  form.addEventListener('change',draw);
  const draft=history.state?.prDraft;
  if(Array.isArray(draft)){
    history.replaceState({...history.state,prDraft:null},'');
    const rows=draft.map(entry=>pending.find(row=>entry.stamp&&choice(row,entry.method)===entry.stamp&&!el('pick',row).disabled));
    // Never silently turn a deferred selection into an independent mission.
    for(const row of pending)el('pick',row).checked=false;
    if(rows.every(Boolean)&&draft.every(r=>!r.after||rows.some(s=>Number(s.dataset.prStage)===r.after.position))){
      rows.forEach((row,n)=>{
        el('pick',row).checked=true;
        if(el('method',row))el('method',row).value=draft[n].method;
      });
      draw();
      rows.forEach((row,n)=>{if(draft[n].after)el('after',row).value=draft[n].after.position;});
      draw();
      rows.forEach((row,n)=>{
        const picks=row.querySelectorAll('[data-pr-field]');
        draft[n].after?.fields.forEach((f,i)=>{picks[i].value=JSON.stringify(f);});
      });
    }else el('alert').textContent='The assignments changed. Choose the remaining steps again.';
  }
  draw();
  if(recommend&&location.hash==='#linked'&&!draft){
    if(!selected().length)selectRoute();
    history.replaceState(history.state,'',location.pathname+location.search);
  }
  if(!send)return;
  el('return').onclick=()=>jump(send.disabled?el('jump'):send);
  let pendingRequest=false;
  form.onsubmit=async event=>{
    event.preventDefault();
    if(pendingRequest||send.disabled)return;
    const teams=selected().map(row=>({position:Number(row.dataset.prStage),stamp:choice(row),method:mode(row)==='connected'?'ordered':mode(row),
      ...(passes(row)&&{after:passes(row)})}));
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
