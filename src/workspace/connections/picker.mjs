function element(tag,text){
  const el=document.createElement(tag);
  if(text)el.textContent=text;
  return el;
}

export function connectionPicker(box){
  const get=key=>box.querySelector('[data-link-'+key+']');
  const enabled=get('crew'),list=get('list'),summary=get('summary');
  let signature,choice,controls=[],previouslyConnected=false,edited=false;
  function selection(){
    if(!enabled.checked||!controls.length)return {};
    return {passes:controls.filter(row=>row.input.checked).map(row=>row.edge)};
  }
  function describe(){
    const selected=controls.filter(row=>row.input.checked);
    const people=new Set(selected.map(row=>row.edge[2]));
    const count=selected.length+' field'+(selected.length===1?'':'s')+' for '+people.size+
      (people.size===1?' recipient':' recipients');
    summary.textContent='Review handoffs · '+count;
    const text=enabled.checked?
      (selected.length?'Will share '+count+' inside this team.':'Each specialist will start from the lead without earlier proposal fields.')+
      ' Review the order before dispatch.':
      edited?'Team changed. Review the handoffs and reconnect if you want to use them.':
      previouslyConnected?'The original keeps its saved handoffs. Review these suggestions before connecting this copy.':
      'Optional. Choose exactly which proposal fields each person can build on.';
    const status=get('status');
    if(status.textContent!==text)status.textContent=text;
  }
  function render(data,restore){
    controls=[];
    list.replaceChildren();
    const order=new Map(data.jobs.map(([id,ask],i)=>[id,{ask,i}]));
    const standard=id=>order.has(id)&&order.get(id).ask===choice.standard[id]?.job;
    if(order.size===data.jobs.length&&!order.has(data.lead)){
      for(const [id] of data.jobs){
        const row=choice.connections.find(item=>item.id===id);
        if(!row||!standard(id)||!row.read.every(field=>
          standard(field.from)&&order.get(field.from).i<order.get(id).i))continue;
        const fieldset=element('fieldset');
        fieldset.append(element('legend',row.name),element('p',row.why));
        for(const {from,key,label,name} of row.read){
          const edge=[from,key,id];
          const item=element('label'),input=element('input');
          input.type='checkbox';
          input.checked=!restore||restore.some(([a,k,b])=>a===from&&k===key&&b===id);
          input.addEventListener('input',()=>{enabled.checked=true;});
          controls.push({edge,input});
          item.append(input,element('span',name+' · '+label));
          fieldset.append(item);
        }
        list.append(fieldset);
      }
    }
    box.hidden=!controls.length;
    enabled.checked=!!restore&&!!controls.length;
  }
  function refresh(data){
    const next=JSON.stringify([data.lead,data.jobs]);
    if(next!==signature){
      if(signature!==undefined)edited=true;
      render(data,signature===undefined?data.passes:undefined);
      signature=next;
    }
    describe();
  }
  function mount(source,data){
    choice=source;
    signature=undefined;
    previouslyConnected=!!data.sequence;
    edited=false;
    box.querySelector('details').open=false;
    refresh(data);
  }
  function all(value){
    for(const row of controls)row.input.checked=value;
    enabled.checked=true;
    enabled.dispatchEvent(new Event('input',{bubbles:true}));
  }
  get('all').onclick=()=>all(true);
  get('none').onclick=()=>all(false);
  return {selection,refresh,mount};
}
