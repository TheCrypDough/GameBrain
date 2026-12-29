// Capture only verified, flat controls. A camera reference, generated
// frames, guide overlays and possible puzzle solution never enter the pair.
export function differences(fields,a,b){
  return fields.filter(f=>a[f.name]!==b[f.name]).map(({name,label,options})=>{
    const value=v=>options&&Object.hasOwn(options,v)?options[v]:String(v);
    return {name,label,A:value(a[name]),B:value(b[name])};
  });
}

export function variationDesk(root,fields,read,apply,form){
  const section=root.querySelector('[data-variants]');
  const at=k=>section.querySelector('[data-vr="'+k+'"]');
  const quick=root.querySelector('[data-quick]');
  const buttons=code=>[at(code),quick.querySelector('[data-see="'+code+'"]')];
  const panel=at('panel'),start=at('start'),end=at('end'),confirm=at('confirm');
  const rows=at('rows'),status=at('status'),recover=at('recover');
  let pair=null,active='B',delta=[];
  const other=()=>active==='A'?'B':'A';
  function cell(row,key,text){
    const el=document.createElement(key==='setting'?'th':'td');
    if(key==='setting')el.scope='row';
    else el.dir='auto';
    el.textContent=text||'Empty';
    row.append(el);
  }
  const single=root.querySelector('[data-rl="single"]');
  let stored=false;
  function choose(){
    stored=form.crew?.update(pair,!!read()&&!!delta.length,active);
    if(!single)return;
    const warn=single.closest('label');
    single.checked=false;
    warn.hidden=!!stored||!pair||!delta.length||!read();
    warn.querySelector('span').textContent=warn.hidden?'':'Save '+active+' only. Unsaved changes to '+other()+' will be lost when the editor closes.';
  }
  function sync(){
    const current=read();
    start.disabled=!current;
    form.edit?.sync(!!pair);
    if(!pair)return;
    end.hidden=false;
    confirm.hidden=true;
    if(current)pair[active]={...current.settings};
    delta=differences(fields,pair.A,pair.B);
    choose();
    for(const code of ['A','B'])for(const button of buttons(code)){
      button.disabled=!current;
      button.setAttribute('aria-pressed',String(code===active));
    }
    end.disabled=!current;
    recover.hidden=!!current;
    rows.replaceChildren();
    at('diff').hidden=!current||!delta.length;
    if(!current){
      status.textContent='Editing '+active+'. Fix the invalid setting or restore the last valid version to switch.';
      return;
    }
    if(delta.length&&!stored)form.changed();
    status.textContent='Editing '+active+' · '+(delta.length?delta.length+(delta.length===1?' difference':' differences'):
      'Both versions match. Change a setting to compare.');
    for(const item of delta){
      const row=document.createElement('tr');
      cell(row,'setting',item.label);
      cell(row,'A',item.A);
      cell(row,'B',item.B);
      rows.append(row);
    }
  }
  start.onclick=()=>{
    const current=read();
    if(!current||pair)return;
    active='B';
    pair={A:{...current.settings},B:{...current.settings}};
    start.hidden=true;
    panel.hidden=quick.hidden=false;
    sync();
    at('B').focus({preventScroll:true});
  };
  for(const code of ['A','B'])for(const button of buttons(code))button.onclick=()=>{
    if(!pair||!read()||code===active)return;
    active=code;
    apply(pair[active]);
  };
  recover.onclick=()=>{
    apply(pair[active]);
    at(active).focus({preventScroll:true});
  };
  function close(){
    panel.hidden=quick.hidden=true;
    rows.replaceChildren();
    pair=null;
    choose();
    form.edit?.sync(false);
    form.review();
    start.hidden=false;
    start.focus({preventScroll:true});
  }
  end.onclick=()=>{
    if(stored||!delta.length)return close();
    end.hidden=true;
    confirm.hidden=false;
    at('warning').textContent='Keep editing '+active+' and discard '+other()+' in this tab?';
    at('stay').focus({preventScroll:true});
  };
  at('stay').onclick=()=>{
    confirm.hidden=true;
    end.hidden=false;
    end.focus({preventScroll:true});
  };
  at('discard').onclick=close;
  form.crew?.onSaved(()=>{choose();form.review();});
  function resume(){
    const saved=form.crew?.restored;
    if(!saved)return;
    active=saved.answer?.pick??(saved.kind==='mix'?'B':'A');
    pair={A:{...saved.pair.A},B:{...saved.pair.B}};
    start.hidden=true;
    panel.hidden=quick.hidden=false;
    apply(pair[active]);
  }
  return {sync,resume};
}
