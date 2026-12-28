export function directTeam({root,data,saved,offers,refresh}){
  const el=name=>root.querySelector('[data-ac-'+name+']');
  const panel=el('team');
  if(!panel)return {selected:()=>[],changed(){},dirty:()=>false};
  const catalog=new Map([...saved,...offers].map(item=>[item.token,item]));
  const chosen=new Map(saved.map(option=>[option.control,option]));
  const selected=()=>[...chosen.values()].map(row=>row.token);
  const initial=JSON.stringify(selected());
  const history=[];
  const undo=el('undo'),clear=el('clear'),summary=el('summary'),list=el('chosen');
  function display(){
    undo.disabled=!history.length;
    clear.disabled=!chosen.size;
    summary.textContent=chosen.size?chosen.size+' credited':offers.length+' suggestions';
    list.replaceChildren(...[...chosen.values()].map(row=>{
      const link=document.createElement('a');
      link.href=(root.dataset.project??root.dataset.studio.slice(0,-'/actors'.length))+'/missions/'+row.mission+'#task-'+row.task;
      link.textContent=row.label+' · '+row.text+' · '+(row.held?'You via ':'')+row.name+' ↗';
      return link;
    }));
    for(const btn of panel.querySelectorAll('[data-ac-try]')){
      const active=btn.dataset.acTry.split(' ').every(token=>{
        const slot=catalog.get(token);
        return chosen.get(slot.control)?.token===token;
      });
      btn.setAttribute('aria-pressed',active);
    }
  }
  function remember(){
    history.push({data:structuredClone(data),credits:[...chosen]});
    if(history.length>24)history.shift();
  }
  panel.addEventListener('click',event=>{
    const button=event.target.closest('[data-ac-try]');
    if(!button||button.getAttribute('aria-pressed')==='true')return;
    remember();
    for(const key of button.dataset.acTry.split(' ')){
      const row=catalog.get(key);
      if(row.control==='look.expression')data.look.expression=row.value;
      else data[row.control]=row.value;
      chosen.set(row.control,row);
    }
    display();refresh();
  });
  undo.onclick=()=>{
    const before=history.pop();
    if(!before)return;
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
  return {selected,changed(tokens){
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
    for(const [key,option] of chosen){
      const value=key==='look.expression'?data.look.expression:data[key];
      if(value!==option.value)chosen.delete(key);
    }
    display();
  },dirty:()=>JSON.stringify(selected())!==initial};
}
