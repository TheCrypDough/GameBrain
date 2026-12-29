// Capture only verified, flat controls. A camera reference, generated
// frames, guide overlays and possible puzzle solution never enter the pair.
export function differences(fields,a,b){
  return fields.filter(f=>a[f.name]!==b[f.name]).map(({name,label,options})=>{
    const value=v=>options&&Object.hasOwn(options,v)?options[v]:String(v);
    return {name,label,A:value(a[name]),B:value(b[name])};
  });
}

// The live editor owns the transport, input events and export. The other
// picture is a read-only rehearsal of its checked settings at the same
// index. Never clone a form or dispatch interaction on behalf of a player.
function pairedScreens(root,rail,screen){
  const control=id=>rail.querySelector('[data-screen="'+id+'"]');
  const both=control('both'),wipe=control('wipe'),reveal=control('reveal');
  const {source,steps}=screen;
  const box=document.createElement('div');
  box.className='rl-matched'+(steps?' rl-matched-rules':'');
  const slots={},heads={};
  for(const side of ['A','B']){
    const title=document.createElement('strong');
    title.dataset.screenTitle=side;
    const slot=document.createElement('div');
    slot.dataset.screenSide=side;
    heads[side]=title;
    slots[side]=slot;
    box.append(title,slot);
  }
  const passive=document.createElement('div');
  passive.className=steps?'rl-demo':'xs-monitor';
  passive.dataset.shadow='';
  const target=steps?passive:document.createElement('canvas');
  if(!steps){
    target.width=960;
    target.height=540;
    passive.append(target);
  }
  let signature,other,current,side,mode;
  function detach(){
    if(box.parentNode){
      box.before(source);
      box.remove();
    }
    other=signature=null;
  }
  const first=control('first'),note=control('message');
  let scan;
  function resetScan(){
    if(!first)return;
    scan=null;
    first.disabled=!current;
    note.textContent='';
  }
  function inspection(refresh){
    if(!screen.find)return;
    first.hidden=false;
    first.onclick=async()=>{
      if(!current||scan)return;
      if(!mode){mode='both';refresh();screen.redraw();}
      if(!other)return;
      const token=scan={};
      first.disabled=true;
      note.textContent='Checking the pictures…';
      try{
        const n=await screen.find(current,other,()=>token!==scan);
        if(token!==scan)return;
        if(n>=0)screen.jump(n);
        note.textContent=n>=0?'First picture change · f'+n:
          'Pictures match across the shared frames. Check length and playback rate separately.';
      }catch{
        if(token===scan)note.textContent='Could not compare the pictures. You can still scrub through both versions.';
      }finally{
        if(token===scan){scan=null;first.disabled=false;}
      }
    };
  }
  function mount(){
    const on=!!(current&&other&&mode);
    both.setAttribute('aria-pressed',String(mode==='both'));
    wipe?.setAttribute('aria-pressed',String(mode==='wipe'));
    if(reveal)reveal.hidden=!on||mode!=='wipe';
    if(!on)return detach();
    if(!box.parentNode)source.before(box);
    box.dataset.mode=mode;
    box.dataset.editing=side;
    if(source.parentElement!==slots[side]){
      slots[side].append(source);
      slots[side==='A'?'B':'A'].append(passive);
    }
  }
  function sync(pair,selected,trial){
    current=trial;
    side=selected;
    resetScan();
    if(!pair)mode=null;
    both.disabled=!trial;
    if(wipe)wipe.disabled=!trial;
    if(mode&&trial&&pair){
      const values=pair[side==='A'?'B':'A'];
      const stamp=JSON.stringify(values);
      if(!other||signature!==stamp){
        other=screen.check(values);
        signature=stamp;
      }
    }
    mount();
  }
  const held=steps?' · last step':' · last frame';
  function paint(at){
    if(!box.parentNode||!current||!other)return false;
    const b=side==='A'?'B':'A';
    const last=screen.last(other),index=Math.min(last,at);
    heads[side].textContent=side+' · Editing · '+screen.label(current,at);
    heads[b].textContent=b+' · '+screen.label(other,index)+(index<at?held:'');
    screen.paint(target,other,index);
    return true;
  }
  function controls(refresh){
    inspection(refresh);
    for(const button of [both,wipe])if(button)button.onclick=()=>{
      mode=button.dataset.screen===mode?null:button.dataset.screen;
      refresh();
      screen.redraw();
    };
    if(reveal){
      const range=reveal.querySelector('input');
      range.oninput=()=>{
        box.style.setProperty('--split',range.value+'%');
        range.setAttribute('aria-valuetext',range.value+'% A and '+(100-range.valueAsNumber)+'% B');
      };
      range.oninput();
    }
  }
  function end(){
    const active=!!box.parentNode;
    resetScan();
    sync(null,side,current);
    if(active)screen.redraw();
  }
  return {sync,paint,controls,end};
}

export function variationDesk(root,fields,read,apply,form,screen){
  const section=root.querySelector('[data-variants]');
  const at=k=>section.querySelector('[data-vr="'+k+'"]');
  const quick=root.querySelector('[data-quick]');
  const buttons=code=>[at(code),quick.querySelector('[data-see="'+code+'"]')];
  const panel=at('panel'),start=at('start'),end=at('end'),confirm=at('confirm');
  const rows=at('rows'),status=at('status'),recover=at('recover');
  let pair=null,active='B',delta=[];
  const screens=pairedScreens(root,quick,screen);
  screens.controls(()=>screens.sync(pair,active,read()));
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
    screens.sync(pair,active,current);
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
    screens.end();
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
    active=saved.history?.side??saved.answer?.pick??(saved.kind==='mix'?'B':'A');
    pair={A:{...saved.pair.A},B:{...saved.pair.B}};
    start.hidden=true;
    panel.hidden=quick.hidden=false;
    apply(pair[active]);
  }
  function alternate(){
    const current=read();
    return pair&&current&&differences(fields,current.settings,pair[other()]).length?
      {side:active,other:{...pair[other()]}}:null;
  }
  function restorePair(current,alternate){
    active=alternate.side;
    pair={[active]:{...current},[other()]:{...alternate.other}};
    start.hidden=true;
    panel.hidden=quick.hidden=false;
  }
  return {sync,resume,alternate,restorePair,paint:screens.paint};
}
