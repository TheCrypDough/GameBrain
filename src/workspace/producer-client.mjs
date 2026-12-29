import {rehearsal} from './rehearsal-client.mjs';
import {patternControls} from './pattern-client.mjs';
import {watchProducer} from './pulse-client.mjs';

// Navigation only. Derive the assignments and models from the current
// producer preview, including exclusions, edits and "Ask separately".
function followPerson(root,pending,jump){
  const box=root.querySelector('[data-pr-person]');
  if(!box||!pending.length)return ()=>{};
  const select=box.querySelector('select'),list=box.querySelector('ol');
  const origin=location.hash.startsWith('#follow=')?location.hash.slice(8):'';
  const names=new Map();
  const items=pending.flatMap(row=>[...row.querySelectorAll('[data-pr-role]')].map(slot=>{
    const id=slot.dataset.prRole;
    names.set(id,slot.dataset.prName);
    return {row,slot,id};
  }));
  for(const [id,name] of [...names].sort((a,b)=>a[1].localeCompare(b[1]))){
    select.append(new Option(name,id));
  }
  if(names.has(origin))select.value=origin;
  box.open=names.has(origin);
  box.hidden=false;
  const note=box.querySelector('[role=status]');
  function render(){
    const id=select.value;
    list.replaceChildren();
    let count=0;
    for(const item of items){
      const {row,slot}=item;
      const show=item.id===id&&!slot.hidden;
      slot.toggleAttribute('data-pr-target',show);
      if(!show)continue;
      const step=row.dataset.prStage;
      const job=slot.dataset.prJob;
      const model=slot.querySelector('span').textContent;
      const name=row.querySelector('.pr-choose strong').textContent;
      const li=document.createElement('li'),link=document.createElement('button');
      link.type='button';
      link.textContent=step+' · '+name+' ↓';
      link.onclick=()=>jump(slot);
      const purpose=document.createElement('p'),destination=document.createElement('small');
      purpose.textContent=job;
      destination.textContent=model+(slot.hasAttribute('data-pr-online')?' · subscription':'')+
        (row.querySelector('[data-pr-pick]').disabled?' · step unavailable':'');
      li.append(link,purpose,destination);
      list.append(li);
      count++;
    }
    note.textContent=!id?'Choose someone to see their open assignments.':
      count?names.get(id)+' · '+count+(count===1?' open step':' open steps'):
      names.get(id)+' has no assignments with these settings.';
  }
  select.onchange=()=>{
    if(!location.hash||location.hash.startsWith('#follow=')){
      history.replaceState(history.state,'',location.pathname+location.search+(select.value?'#follow='+select.value:''));
    }
    render();
  };
  return render;
}

export function producerRoom(root,path,request,issue){
  const form=root.querySelector('[data-pr-form]');
  if(!form)return;
  rehearsal(root,path,request,issue);
  const el=(key,node=form)=>node.querySelector('[data-pr-'+key+']');
  const send=el('send'),error=el('error');
  const jump=node=>{node.focus({preventScroll:true});node.scrollIntoView({block:'start'});};
  el('jump').onclick=()=>jump(el('heading'));
  const pending=[...form.querySelectorAll('[data-pr-stamp]')];
  const follow=followPerson(root,pending,jump);
  const mode=row=>el('method',row)?.value??(el('lead',row)?'ordered':'separate');
  const choice=(row,method=mode(row))=>method==='connected'?row.dataset.prAlternate:row.dataset.prStamp;
  const selected=()=>pending.filter(row=>el('pick',row).checked&&!el('pick',row).disabled);
  const needsReview=row=>!!(passes(row)&&el('review',row)?.checked);
  function passes(row){
    const source=el('after',row)?.value;
    if(!source)return;
    const fields=[...row.querySelectorAll('[data-pr-field]')].filter(n=>n.value).map(n=>JSON.parse(n.value));
    return source==='several'?{sources:fields}:{position:Number(source),fields};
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
      if(earlier.length>=2||current==='several')from.add(new Option('After several steps…','several'));
      if(current&&current!=='several'&&!selectedSource)from.add(new Option('Step '+current+' · no longer selected',current));
      from.value=current;from.dataset.list=codes;
    }
    const pass=el('pass',row),many=current==='several';
    pass.hidden=!current;
    const container=el('fields',row);
    const sourceKey=many?'several-'+codes:current;
    if(container.dataset.source!==sourceKey){
      const previous=many&&container.dataset.source?.startsWith('several-')?
        [...container.querySelectorAll('select')].map(node=>[node.value,node.selectedOptions[0]?.textContent]):[];
      container.replaceChildren();
      const sources=many?earlier:selectedSource?[selectedSource]:[];
      if(sources.length||many){
        for(let index=0;index<(many?6:3);index++){
          const field=document.createElement('select');
          field.dataset.prField='';
          field.setAttribute('aria-label','Pass field '+(index+1)+(many?'':' from step '+current)+' to step '+row.dataset.prStage);
          field.add(new Option(index?'Add another field…':'Choose an answer…',''));
          for(const item of sources){
            const position=Number(item.dataset.prStage);
            const items=JSON.parse(el('exports',item).dataset.prExports);
            for(const {role,field:name,author,label,cost} of items){
              const data=many?{position,role,field:name}:{role,field:name};
              const choice=new Option((many?position+' · ':'')+author+' · '+label,JSON.stringify(data));
              if(many)choice.dataset.cost=cost;
              field.add(choice);
            }
          }
          const [saved,label]=previous[index]??[];
          if(saved){
            field.value=saved;
            if(!field.value){
              field.add(new Option(label??'Previous source',saved));
              field.value=saved;
            }
          }
          container.append(field);
        }
      }
      container.dataset.source=sourceKey;
    }
    if(!current)return '';
    const picks=[...container.querySelectorAll('select')];
    const values=new Set(picks.map(n=>n.value).filter(Boolean));
    picks.forEach((node,index)=>{
      node.hidden=!!index&&!node.value&&!picks[index-1].value;
      for(const option of node.options)option.disabled=option.value!==node.value&&values.has(option.value);
    });
    let problem=!many&&!selectedSource?'Select the earlier step again, or choose a different start.':
      !values.size?'Choose at least one answer to send.':'';
    if(many){
      const chosen=picks.filter(p=>p.value).map(p=>p.selectedOptions[0]);
      const groups=Map.groupBy(chosen,option=>JSON.parse(option.value).position);
      const length=chosen.reduce((n,option)=>n+Number(option.dataset.cost),0);
      if(chosen.some(o=>!o.dataset.cost))problem='An earlier step was removed. Select it again or replace its answer.';
      else if(groups.size<2)problem='Choose answers from two or more earlier steps.';
      else if([...groups.values()].some(fields=>fields.length>3))problem='Choose up to three answers from each earlier step.';
      else if(length>Number(box.dataset.prSpace))problem='These answers may exceed the message limit. Choose fewer or shorter answers.';
    }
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
      const draft=selected().map(row=>({stamp:choice(row),method:mode(row),after:passes(row),review:needsReview(row)}));
      try{history.replaceState({...history.state,prDraft:draft},'');}catch{}
      location.reload();
    }catch(error){
      form.inert=false;issue(el('alert'),error);el('alert').scrollIntoView({block:'nearest'});
    }
  });

  const recommend=el('recommend'),join=el('join'),clear=el('clear');
  let resetFocus=recommend??join;
  function selectRoute(button=recommend){
    if(selected().length)return;
    resetFocus=button;
    const steps=JSON.parse(button.dataset.prJoin??button.dataset.prRecommend);
    const links=button===join||button.hasAttribute('data-pr-combine')?steps:steps.map((after,i)=>({position:i+2,after}));
    for(const row of pending)el('pick',row).checked=true;
    draw();
    for(const {position,after} of links)
      el('after',pending[position-1]).value=after.sources?'several':after.position;
    draw();
    for(const {position,after} of links){
      const fields=pending[position-1].querySelectorAll('[data-pr-field]');
      fields.forEach(node=>{node.value='';});
      (after.sources??after.fields).forEach((item,i)=>{fields[i].value=JSON.stringify(item);});
    }
    draw();
    if(!links.every(({position,after})=>JSON.stringify(passes(pending[position-1]))===JSON.stringify(after))){
      clear.onclick();
      el('alert').textContent='These fields changed. Choose the teams and answers again.';
    }
  }
  if(recommend||join){
    for(const button of [recommend,join].filter(Boolean))button.onclick=()=>{
      selectRoute(button);
      jump(clear.hidden?button:clear);
    };
    clear.onclick=()=>{
      for(const row of pending){
        el('pick',row).checked=false;
        if(el('after',row))el('after',row).value='';
      }
      draw();
      resetFocus.focus();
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
  const refreshPattern=patternControls({root,form,path,send:request,issue,pending,selected,passes,mode,choice,el,draw});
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
    follow();
    if(!send)return;
    const current=selected();
    if(recommend)recommend.hidden=!!current.length;
    if(join){
      join.hidden=!!current.length;
      el('already').hidden=!current.length;
    }
    if(clear)clear.hidden=!current.length;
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
      const after=passes(row),from=after.position;
      const picks=[...row.querySelectorAll('[data-pr-field]')].filter(n=>n.value);
      if(after.sources)return picks.map(node=>'Step '+node.selectedOptions[0].textContent+' → '+row.dataset.prStage).join('\n');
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
    const gates=current.filter(needsReview).map(row=>row.dataset.prStage);
    if(!problems.length&&gates.length)el('linked').textContent+='\nWait for my review before step '+gates.join(', ')+'.';
    const members=current.flatMap(row=>[...row.querySelectorAll('.pr-members li:not([hidden])')]);
    const online=members.filter(n=>n.hasAttribute('data-pr-online'));
    send.disabled=!members.length||!!problems.length;
    refreshPattern();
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
    const included=position=>rows.some(s=>Number(s.dataset.prStage)===position);
    if(rows.every(Boolean)&&draft.every(r=>!r.after||(r.after.sources?
      r.after.sources.every(s=>included(s.position)):included(r.after.position)))){
      rows.forEach((row,n)=>{
        el('pick',row).checked=true;
        if(el('method',row))el('method',row).value=draft[n].method;
        if(el('review',row))el('review',row).checked=!!draft[n].review;
      });
      draw();
      rows.forEach((row,n)=>{if(draft[n].after)el('after',row).value=draft[n].after.sources?'several':draft[n].after.position;});
      draw();
      rows.forEach((row,n)=>{
        const picks=row.querySelectorAll('[data-pr-field]');
        const after=draft[n].after;
        if(after)for(const [i,field] of (after.sources??after.fields).entries())picks[i].value=JSON.stringify(field);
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
      ...(passes(row)&&{after:passes(row)}),...(needsReview(row)&&{review:true})}));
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
