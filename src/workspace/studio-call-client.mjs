const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(v);

export function studioCallClient(root,path,request,issue){
  const form=root.querySelector('[data-dc]');
  if(!form)return;
  const el=(key,scope=form)=>scope.querySelector('[data-dc-'+key+']');
  const groups=[...form.querySelectorAll('[data-dc-group]')].map(section=>({
    section,button:el('select',section),name:section.dataset.dcGroup,
    rows:[...section.querySelectorAll('[data-dc-job]')].map(item=>({
      item,box:el('pick',item),lineup:section.dataset.dcLineup,position:Number(item.dataset.dcJob),step:Number(item.dataset.dcStep),
      name:item.dataset.dcName,model:item.dataset.dcModel,online:item.hasAttribute('data-dc-online'),
      started:item.hasAttribute('data-dc-started'),lead:item.hasAttribute('data-dc-lead'),
      search:(section.dataset.dcGroup+' '+item.textContent).toLowerCase()
    }))
  }));
  const rows=groups.flatMap(g=>g.rows);
  const find=el('find'),view=el('view'),send=el('send'),accept=el('accept');
  const chosen=()=>rows.filter(r=>r.box.checked&&!r.box.disabled);
  const visible=list=>list.filter(r=>!r.item.hidden&&!r.box.disabled);
  let busy=false,prior;
  function filter(){
    const terms=find.value.toLowerCase().trim().split(/\s+/u);
    let shown=0;
    for(const group of groups){
      for(const r of group.rows){
        const show={all:true,leads:r.lead,local:!r.online&&r.model,online:r.online,active:r.started,
          selected:r.box.checked,ready:!r.box.disabled}[view.value];
        r.item.hidden=!show||!terms.every(word=>r.search.includes(word));
        if(!r.item.hidden)shown++;
      }
      group.section.hidden=!group.rows.some(r=>!r.item.hidden);
      if(group.button)group.button.disabled=!visible(group.rows).some(r=>!r.box.checked);
    }
    el('none').hidden=shown>0;
    el('results').textContent=shown+' of '+rows.length+' shown';
    if(!send)return;
    const rest=visible(rows).filter(r=>!r.box.checked).length;
    el('add').textContent=rest?'Select '+rest+' shown':visible(rows).length?'All shown selected':'None available';
    el('add').disabled=!rest;
  }
  function draw(reset=false){
    if(reset)remember({crew:form.dataset.dc,stamps:chosen().map(r=>r.box.value)});
    filter();
    if(!send)return;
    if(reset){
      accept.checked=false;
      el('restored').hidden=true;
    }
    const picked=chosen(),count=picked.length,online=picked.filter(r=>r.online).length;
    const outside=picked.filter(r=>r.item.hidden).length;
    el('count').textContent=count+' selected';
    el('jump').textContent='Review '+count;
    el('totals').textContent=!count?'Choose a person or a department.':
      (count-online)+' local · '+online+' via subscriptions'+(outside?' · '+outside+' outside this filter':'');
    el('consent').hidden=!online;
    el('list').replaceChildren(...picked.map(r=>{
      const li=document.createElement('li'),remove=document.createElement('button');
      remove.type='button';remove.textContent='×';
      remove.setAttribute('aria-label','Remove '+r.name);
      remove.onclick=()=>{r.box.checked=false;draw(true);el('count').focus();};
      li.textContent=r.name+(r.online?' · '+r.model:'');
      li.append(remove);
      return li;
    }));
    el('clear').disabled=!count;
    send.disabled=!count||busy||online>0&&!accept.checked;
  }
  find.oninput=()=>draw();
  view.onchange=()=>draw();
  for(const row of rows)row.box.onchange=()=>draw(true);
  function select(list,on=true){
    for(const r of list)r.box.checked=on;
    draw(true);
  }
  if(send){
    for(const g of groups)if(g.button)g.button.onclick=()=>select(visible(g.rows));
    el('add').onclick=()=>select(visible(rows));
    el('clear').onclick=()=>select(rows,false);
    el('jump').onclick=()=>{el('count').focus();el('review').scrollIntoView({block:'start'});};
    accept.onchange=()=>draw();
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    // Searching with Enter must never start work, even on mobile.
    if(!send||event.submitter!==send||busy||send.disabled)return;
    const selected=chosen(),online=selected.some(r=>r.online);
    if(!selected.length||online&&!accept.checked)return;
    const pick=selected.map(r=>[r.position,r.box.value]);
    const key=JSON.stringify(pick);
    if(prior?.key!==key)prior={key,id:crypto.randomUUID()};
    const payload={kind:'studio-call',request:prior.id,crew:form.dataset.dc,pick,online};
    busy=true;form.inert=true;el('error').textContent='';
    try{
      const result=await request(path+'/produce',payload);
      if(result?.request!==payload.request||result.crew!==payload.crew||result.mode!==form.dataset.dcMode||
        !Array.isArray(result.created)||result.created.length!==selected.length||
        new Set(result.created.map(c=>c?.mission)).size!==selected.length||
        !result.created.every((c,i)=>c?.lineup===selected[i].lineup&&c.position===selected[i].step&&uuid(c.mission)&&uuid(c.workflow)))
        throw new Error('Missing Studio call receipt. Retry this selection to reopen the same missions.');
      remember(null);location.reload();
    }catch(error){
      busy=false;form.inert=false;
      issue(el('error'),error);
      el('error').scrollIntoView({block:'nearest'});
    }
  };
  find.onkeydown=event=>{if(event.key==='Enter')event.preventDefault();};
  // Keep only opaque stamps in this history entry. Back and refresh
  // revalidate against today's permissions and never carry online consent.
  const draft=history.state?.studioCall;
  function remember(studioCall){
    try{history.replaceState({...history.state,studioCall},'');}catch{ /* in-memory picks still work */ }
  }
  window.addEventListener('pageshow',e=>{
    if(e.persisted){location.reload();return;}
    const stamps=draft?.crew===form.dataset.dc&&Array.isArray(draft.stamps)?draft.stamps:[];
    for(const r of rows)r.box.checked=!r.box.disabled&&stamps.includes(r.box.value);
    draw(true);
    if(stamps.length){
      const count=chosen().length;
      el('restored').hidden=false;
      el('restored').textContent='Restored '+count+' of '+stamps.length+' selections. '+
        (count<stamps.length?'Some assignments or models changed. ':'')+'Review the list before sending.';
    }
  });
  draw();
}
