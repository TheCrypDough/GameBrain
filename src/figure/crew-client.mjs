export function directTeam({root,scope=root,data,saved,offers,refresh,readControl,writeControl,predictions,keepOnOpen=[],blockedReason='need moving fabric',usable=()=>true,describe=(_,value)=>String(value)}){
  const el=name=>(name==='canvas'?root:scope)?.querySelector('[data-ac-'+name+']');
  const panel=el('team');
  if(!panel)return {selected:()=>[],changed(){},dirty:()=>false};
  const catalog=new Map([...saved,...offers].map(item=>[item.token,item]));
  const chosen=new Map(saved.map(option=>[option.control,option]));
  const selected=()=>[...chosen.values()].map(row=>row.token);
  let initial=JSON.stringify(selected());
  const current=key=>readControl?readControl(key):key.startsWith('look.')?data.look[key.slice(5)]:data[key];
  // Guards apply across rounds, including the earlier replies folded below.
  // They belong to this editing session. The Studio persists only real
  // choices and verified credits, never these temporary checkboxes.
  const keep=new Set(keepOnOpen),last=new Map();
  const groups=[...panel.querySelectorAll('[data-ac-compare]')].map(box=>{
    const rows=[...box.querySelectorAll('[data-ac-keep]')].map(input=>{
      const item=catalog.get(input.dataset.acKeep);
      input.onchange=()=>{
        if(input.checked)keep.add(item.control);else keep.delete(item.control);
        compare();
      };
      return {input,item,mine:input.closest('label').querySelector('[data-ac-current]')};
    });
    const set=enabled=>{
      for(const {item} of rows){
        if(enabled)keep.add(item.control);else keep.delete(item.control);
      }
      compare();
    };
    box.querySelector('[data-ac-preserve]').onclick=()=>set(true);
    box.querySelector('[data-ac-allow]').onclick=()=>set(false);
    return {box,rows,button:box.closest('.ac-run').querySelector('[data-ac-group]')};
  });
  const applicable=button=>{
    const candidates=button.dataset.acTry.split(' ').map(key=>catalog.get(key))
      .filter(item=>!button.hasAttribute('data-ac-group')||!keep.has(item.control));
    return candidates.filter(item=>usable(item,candidates));
  };
  function compare(){
    for(const {box,rows,button} of groups){
      const available=applicable(button);
      predictions?.(box,data,available);
      let different=0,kept=0;
      for(const {input,item,mine} of rows){
        const value=current(item.control);
        last.set(item.control,value);
        input.checked=keep.has(item.control);
        mine.textContent=describe(item.control,value);
        if(input.checked)kept++;
        else if(available.includes(item)&&value!==item.value)different++;
      }
      box.querySelector('[data-ac-difference]').textContent=different+' would change'+(kept?' · '+kept+' kept':'');
      const blocked=rows.length-available.length-kept;
      if(blocked)box.querySelector('[data-ac-difference]').textContent+=' · '+blocked+' '+blockedReason;
      button.disabled=!available.length;
      button.textContent=kept||blocked?'Try group · '+available.length+' of '+rows.length:'Try this group';
    }
    for(const btn of panel.querySelectorAll('[data-ac-try]')){
      const rows=applicable(btn);
      btn.disabled=!rows.length;
      const active=rows.length>0&&rows.every(row=>chosen.get(row.control)?.token===row.token);
      btn.setAttribute('aria-pressed',String(active));
    }
  }
  const history=[];
  const undo=el('undo'),clear=el('clear'),summary=el('summary'),list=el('chosen');
  function display(){
    for(const [key,item] of chosen)if(!usable(item,[]))chosen.delete(key);
    undo.disabled=!history.length;
    clear.disabled=!chosen.size;
    summary.textContent=chosen.size?chosen.size+' credited':offers.length+' suggestions';
    list.replaceChildren(...[...chosen.values()].map(row=>{
      const link=document.createElement('a');
      link.href=(root.dataset.project??root.dataset.studio.slice(0,-'/actors'.length))+'/missions/'+row.mission+'#task-'+row.task;
      link.textContent=row.label+' · '+row.text+' · '+(row.held?'You via ':'')+row.name+' ↗';
      return link;
    }));
    compare();
  }
  function remember(){
    history.push({data:structuredClone(data),credits:[...chosen]});
    if(history.length>24)history.shift();
  }
  function apply(rows){
    if(!rows.length)return;
    remember();
    for(const row of rows){
      if(writeControl)writeControl(row);
      else if(row.control.startsWith('look.'))data.look[row.control.slice(5)]=row.value;
      else data[row.control]=row.value;
      chosen.set(row.control,row);
    }
    display();refresh();
  }
  function tryOne(token){
    const row=catalog.get(token);
    if(!row||!offers.includes(row)||chosen.get(row.control)?.token===token||!usable(row,[row]))return;
    apply([row]);
  }
  panel.addEventListener('click',event=>{
    const button=event.target.closest('[data-ac-try]');
    if(!button||button.getAttribute('aria-pressed')==='true')return;
    apply(applicable(button));
  });
  undo.onclick=()=>{
    const before=history.pop();
    if(!before)return;
    // A proposal may have added an optional setting to an older draft.
    for(const key of Object.keys(data))if(!Object.hasOwn(before.data,key))delete data[key];
    Object.assign(data,before.data);
    chosen.clear();
    for(const [key,value] of before.credits)chosen.set(key,value);
    display();refresh();
  };
  clear.onclick=()=>{
    remember();chosen.clear();display();refresh();
  };
  el('return').onclick=()=>{
    panel.open=false;
    el('canvas').focus({preventScroll:true});
    el('canvas').scrollIntoView({block:'center'});
  };
  display();
  function restore(credits,protectedKeys=[]){
    catalog.clear();
    for(const item of [...credits,...offers])catalog.set(item.token,item);
    chosen.clear();
    for(const item of credits)chosen.set(item.control,item);
    initial=JSON.stringify(selected());
    keep.clear();
    for(const key of protectedKeys)keep.add(key);
    last.clear();
    history.length=0;
    display();
  }
  const snapshot=()=>({credits:[...chosen.values()],protectedKeys:[...keep]});
  const protect=keys=>{for(const key of keys)keep.add(key);};
  return {selected,restore,snapshot,protect,tryOne,canUndo:()=>history.length>0,undo:undo.onclick,changed(tokens,manual=tokens===undefined,guard){
    if(guard){
      if(guard.held)keep.add(guard.key);
      else keep.delete(guard.key);
    }
    // A map undo can also restore credits from its local snapshot.
    if(tokens){
      chosen.clear();
      for(const token of tokens){
        const row=catalog.get(token);
        if(row)chosen.set(row.control,row);
      }
    }
    // An edit outside this panel must survive. Discard prior undo snapshots
    // instead of restoring an unrelated name, costume or facial change.
    history.length=0;
    if(manual)for(const [key,value] of last)if(current(key)!==value)keep.add(key);
    for(const [key,option] of chosen){
      if(current(key)!==option.value)chosen.delete(key);
    }
    display();
  },dirty:()=>JSON.stringify(selected())!==initial};
}
