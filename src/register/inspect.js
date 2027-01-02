// Each decoder remains on its own source. All comparison adjustments live
// in this view and leave the underlying trims and decisions untouched.
export function inspect(page){
  const find=selector=>page.querySelector(selector);
  const tools=find('[data-view-tools]');
  if(!tools)return {reset(){}};
  const grid=find('.tk-monitors [data-sides]'),lens=find('[data-lens]');
  const focus=find('[data-focus-area]'),zoom=find('[data-magnify]');
  const mix=find('[data-mix]'),hint=find('[data-mode-tip]');
  const buttons=Array.from(tools.querySelectorAll('[data-look]'));
  const tips={wipe:'Drag across the picture. A on the left, B on the right.',
    blend:'Fade between the two takes. Look for a shift in pose.',
    difference:'Matching pixels are black. Color shows a difference.'};
  const clamp=n=>Math.min(100,Math.max(0,n));
  let x=50,y=50;
  function point(a,b){
    x=clamp(a);y=clamp(b);
    grid.style.setProperty('--x',x+'%');
    grid.style.setProperty('--y',y+'%');
    focus.setAttribute('aria-label','Zoomed view. Horizontal '+Math.round(x)+'%, vertical '+Math.round(y)+'%. Use the arrow keys to move.');
  }
  function magnify(on){
    zoom.setAttribute('aria-pressed',String(on));
    zoom.textContent=on?'Fit picture':'Zoom 2×';
    find('[data-pan-tip]').hidden=!on;
    grid.toggleAttribute('data-zoom',on);
    focus.tabIndex=on?0:-1;
    point(50,50);
  }
  function mode(value){
    for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.look===value));
    lens.hidden=focus.hidden=value==='pair';
    mix.closest('label').hidden=value==='difference';
    if(value==='pair'){
      delete grid.dataset.lookMode;
      magnify(false);
      return;
    }
    grid.dataset.lookMode=value;
    hint.textContent=tips[value];
    mix.setAttribute('aria-label',value==='wipe'?'Wipe position':'Share of take B');
    mix.oninput();
  }
  mix.oninput=()=>{
    const a=grid.dataset.lookMode==='wipe'?Number(mix.value):100-mix.value;
    grid.style.setProperty('--edge',a+'%');
    grid.style.setProperty('--mix',1-a/100);
    mix.setAttribute('aria-valuetext',a+' percent A, '+(100-a)+' percent B');
  };
  for(const button of buttons)button.onclick=()=>mode(button.dataset.look);
  zoom.onclick=()=>magnify(!grid.hasAttribute('data-zoom'));
  const canWipe=()=>grid.dataset.lookMode==='wipe'&&!grid.hasAttribute('data-zoom');
  function slide(event){
    const rect=focus.getBoundingClientRect();
    mix.value=Math.round(clamp(100*(event.clientX-rect.left)/rect.width));
    mix.oninput();
  }
  focus.onpointerdown=event=>{
    if(!canWipe()||!event.isPrimary||event.button!==0)return;
    focus.setPointerCapture(event.pointerId);
    slide(event);
  };
  focus.onpointermove=event=>{
    if(canWipe()&&focus.hasPointerCapture(event.pointerId))slide(event);
  };
  focus.onclick=event=>{
    if(!grid.hasAttribute('data-zoom'))return;
    const rect=focus.getBoundingClientRect();
    // The picture already spans twice its box. Shift the tapped feature
    // towards the middle without revealing any area outside the picture.
    point(x+100*(event.clientX-rect.left)/rect.width-50,y+100*(event.clientY-rect.top)/rect.height-50);
  };
  focus.onkeydown=event=>{
    if(!grid.hasAttribute('data-zoom'))return;
    const delta={ArrowLeft:[-5,0],ArrowRight:[5,0],ArrowUp:[0,-5],ArrowDown:[0,5]}[event.key];
    if(delta){event.preventDefault();point(x+delta[0],y+delta[1])}
    if(event.key==='Escape'){magnify(false);zoom.focus({preventScroll:true})}
  };
  function reset(paired){
    tools.hidden=!paired;
    mix.value=50;
    mode('pair');
  }
  const capture=()=>[grid.dataset.lookMode||'pair',mix.value,
    ...(grid.hasAttribute('data-zoom')?[Math.round(x),Math.round(y)]:['-','-'])];
  function restore(view,v,a,b){
    mix.value=v;
    mode(view);
    magnify(a!=='-');
    if(a!=='-')point(+a,+b);
  }
  return {capture,reset,restore};
}

export function alignControls(page,sides,cards,{stop,align,position}){
  const panel=page.querySelector('[data-sync]');
  if(!panel)return ()=>{};
  const status=panel.querySelector('[data-sync-note]');
  // Keep the last valid alignment until both inputs are valid.
  const invalid=()=>{status.textContent='Both times must fall inside their own trim.'};
  const fields=Array.from(panel.querySelectorAll('[data-cue]'));
  const pending=()=>{status.textContent='Press Line up moments to apply these times.'};
  fields.forEach((field,i)=>{
    field.oninput=pending;
    panel.querySelector('[data-sync-now="'+i+'"]').onclick=()=>{
      stop();
      field.value=position(sides[i])/1000;
      pending();
    };
  });
  panel.querySelector('[data-align]').onclick=()=>{
    if(fields.some(field=>!field.reportValidity())){invalid();return}
    const [a,b]=fields.map(field=>Math.round(field.valueAsNumber*1000));
    align(a,b);
    status.textContent='Matched A at '+a/1000+' s to B at '+b/1000+' s. Playback covers the overlap.';
  };
  panel.querySelector('[data-unlock]').onclick=()=>{
    align(0,0);
    status.textContent='Aligned at each trim’s start.';
  };
  return paired=>{
    const link=page.querySelector('[data-pair-link]');
    link.hidden=panel.hidden=!paired;
    link.querySelector('input').hidden=true;
    link.querySelector('input').value='';
    page.querySelector('[data-pair-status]').textContent='';
    panel.open=false;
    status.textContent='';
    if(paired)fields.forEach((field,i)=>{
      const side=sides[i],mark=cards.get(side.id).dataset.lastMark;
      field.max=(side.end-side.start-1)/1000;
      field.value=mark===''?'':Number(mark)/1000;
      field.placeholder=mark===''?'No mark':'';
    });
  };
}

// No server record or public share. The two trim-relative positions fully
// describe the common playhead and the offset, even after another review.
export function pairLinks(page,cards,sides,{stop,position,refresh,align,look}){
  const message=page.querySelector('[data-pair-status]');
  if(!message)return;
  const box=page.querySelector('[data-pair-link]');
  if(box){
    const text=box.querySelector('input');
    box.querySelector('button').onclick=async()=>{
      if(!sides.every(s=>s.enabled))return;
      stop();
      const parts=[...sides.map(s=>s.id),...sides.map(position),...look.capture()];
      const link=location.origin+location.pathname+'#pair/'+parts.join('/');
      text.hidden=false;
      text.value=link;
      try{
        await navigator.clipboard.writeText(link);
        message.textContent='Copied this moment. Opening it requires access to this Studio.';
      }catch{
        text.focus();
        text.select();
        message.textContent='Copy this selected link. Opening it requires access to this Studio.';
      }
    };
  }
  function restore(){
    if(!location.hash.startsWith('#pair/'))return;
    const pieces=location.hash.slice(6).split('/');
    const [a,b,t,u,mode,mix,x,y]=pieces;
    const percent=value=>/^(?:100|[1-9]?\d)$/u.test(value);
    const available=(id,ms)=>{
      const card=cards.get(id)?.dataset;
      return card?.file&&/^\d{1,9}$/u.test(ms)&&+ms<card.out-card.in;
    };
    if(pieces.length!==8||!box||!['pair','wipe','blend','difference'].includes(mode)||a===b||
      !available(a,t)||!available(b,u)||!percent(mix)||
      !((x==='-'&&y==='-')||(mode!=='pair'&&percent(x)&&percent(y)))){
      message.textContent='Could not restore the comparison. Check this link and both project pins.';
      message.scrollIntoView({block:'center'});
      return;
    }
    sides[0].select.value=a;sides[1].select.value=b;
    refresh();
    align(+t,+u);
    for(const [i,ms] of [t,u].entries())page.querySelector('[data-cue="'+i+'"]').value=ms/1000;
    look.restore(mode,mix,x,y);
    message.textContent='Opened the saved comparison. Playback is paused and muted.';
    page.querySelector('#compare').scrollIntoView({block:'start'});
  }
  for(const link of page.querySelectorAll('[data-finish-pair]'))link.onclick=()=>{
    if(location.hash===link.hash)restore();
  };
  window.addEventListener('hashchange',restore);
  restore();
}
