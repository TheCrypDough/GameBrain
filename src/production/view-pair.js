import {viewFrame} from './view-frame.js';

export async function showPair(root){
  const delta=root.dataset.viewTrial?JSON.parse(root.dataset.viewTrial):null;
  const find=k=>root.querySelector('[data-view-'+k+']');
  const play=find('play'),scrub=find('scrub'),clock=find('clock'),progress=find('progress'),column=find('column');
  const steps=root.querySelectorAll('[data-view-step]');
  const panels=[...root.querySelectorAll('[data-view-frame]')].map(el=>({
    el,canvas:el.querySelector('canvas'),label:el.querySelector('[data-view-label]'),task:new AbortController()
  }));
  let request,frame=0,last=0,fps=1;
  const screens=root.querySelector('.pp-screens');
  const expand=find('expand'),mix=find('mix'),wipe=find('wipe'),split=root.querySelector('[data-side="split"]');
  function leaveSplit(){
    split.hidden=true;
    if(split.getAttribute('aria-pressed')==='true')root.querySelector('[data-side="both"]').click();
  }
  function pause(){
    cancelAnimationFrame(request);
    request=null;
    play.textContent='Play';
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  root.closest('details').addEventListener('toggle',event=>{if(!event.target.open)pause();});
  window.addEventListener('pagehide',e=>{
    pause();
    if(!e.persisted)for(const panel of panels)panel.task.abort();
  });
  function unavailable(panel){
    if(panel.task.signal.aborted)return;
    panel.task.abort();
    panel.view=null;
    delete panel.el.dataset.ready;
    leaveSplit();
    panel.canvas.hidden=true;
    panel.label.textContent='Preview unavailable. Open the original above to check this version.';
    find('status').textContent='One or more pictures could not open. Your saves are unchanged.';
  }
  function render(panel){
    const view=panel.view;
    if(!view||(panel.el.hidden&&panel.n!==undefined))return;
    const pan=view.pan?Number(column.value):0;
    const n=!view.frames?0:progress.checked?Math.round(frame*(view.frames-1)/Math.max(1,last)):
      Math.min(view.frames-1,Math.floor(frame*view.fps/fps));
    if(panel.n===n&&panel.pan===pan)return;
    try{
      const label=view.draw(n,pan);
      panel.label.textContent=label+(view.frames&&!view.exercises?' · Frame '+(n+1)+' / '+view.frames:'');
      panel.n=n;panel.pan=pan;
      panel.el.dataset.ready='';
    }catch{unavailable(panel);}
  }
  function update(){
    for(const panel of panels)render(panel);
    scrub.value=String(frame);
    clock.textContent=panels.some(p=>p.view?.exercises)?'Step '+frame+' / '+last:progress.checked?Math.round(100*frame/Math.max(1,last))+'%':(frame/fps).toFixed(2)+' s';
    scrub.setAttribute('aria-valuetext',clock.textContent);
    for(const btn of steps)btn.disabled=btn.dataset.viewStep==='1'?frame===last:!frame;
  }
  const modes=root.querySelectorAll('[data-side]');
  for(const btn of modes)btn.onclick=()=>{
    for(const item of modes)item.setAttribute('aria-pressed',String(item===btn));
    const choice=btn.dataset.side;
    const single=choice==='0'||choice==='1';
    screens.classList.toggle('pp-single',single);
    screens.classList.toggle('pp-split',choice==='split');
    mix.hidden=choice!=='split';
    panels.forEach(({el},i)=>el.hidden=single&&String(i)!==choice);
    update();
  };
  wipe.oninput=()=>{
    screens.style.setProperty('--wipe',wipe.value+'%');
    wipe.setAttribute('aria-valuetext',wipe.value+(delta?'% Trial':'% Before'));
  };
  const dialog=document.createElement('dialog');
  dialog.className='pp pp-theater';
  dialog.setAttribute('aria-label','Inspect saved pictures');
  root.after(dialog);
  expand.hidden=false;
  expand.onclick=()=>{
    if(dialog.open)return dialog.close();
    dialog.append(root);
    expand.textContent='Done';
    dialog.showModal();
    expand.focus({preventScroll:true});
  };
  dialog.onclose=()=>{
    pause();
    dialog.before(root);
    expand.textContent='Expand';
    expand.focus({preventScroll:true});
  };
  await Promise.all(panels.map(async (panel,index)=>{
    const {el,canvas,task}=panel;
    canvas.addEventListener('webglcontextlost',()=>unavailable(panel),{once:true});
    try{
      const response=await fetch(el.dataset.viewFrame,{signal:task.signal,cache:'no-store',redirect:'error'});
      if(!response.ok)throw Error();
      const payload=await response.json();
      if(delta&&index===0){
        const {key,index:i,value}=delta;
        const {kind,data,plan,clip}=payload;
        const target=kind==='landscape'?(key==='surface'?data:data.land):
          kind==='level'?data:kind==='scene'?(i===undefined?plan:plan.shots[i]):(i===undefined?clip:clip.poses[i]);
        if(!Object.hasOwn(target,key)||typeof target[key]!==typeof value)throw Error('Choose a valid setting.');
        target[key]=value;
      }
      const view=delta&&payload.kind==='level'?
        await (await import('./rehearse-level.js')).rehearse(payload,canvas,task.signal):
        await viewFrame(payload,canvas,task.signal);
      if(task.signal.aborted)return;
      panel.view=view;
      render(panel);
    }catch{unavailable(panel);}
  }));
  const views=panels.map(p=>p.view).filter(Boolean);
  if(views.length===2&&panels.every(p=>p.el.hasAttribute('data-ready')&&p.canvas.isConnected&&!p.canvas.classList.contains('pp-home'))){
    const [a,b]=panels.map(p=>p.canvas);
    split.hidden=a.width*b.height!==b.width*a.height;
  }
  const pan=Math.max(0,...views.map(v=>v.pan||0));
  if(pan){
    column.max=String(pan);
    column.oninput=update;
    find('pan').hidden=false;
  }
  const timed=views.filter(v=>v.frames);
  if(!timed.length)return;
  fps=Math.max(...timed.map(v=>v.fps));
  const reset=()=>{
    last=Math.max(...timed.map(v=>Math.ceil(v.frames*fps/v.fps)))-1;
    play.disabled=last===0;
    scrub.max=String(last);
    frame=0;
  };
  reset();
  find('time').hidden=false;


  const exercise=timed[0].exercises;
  find('mode').hidden=timed.length<2||!!exercise;
  if(exercise){
    const routes=find('route');
    find('exercise').hidden=false;
    for(const [i,label] of exercise.entries())routes.add(new Option(label,String(i)));
    routes.disabled=exercise.length===1;
    routes.onchange=()=>{
      pause();
      for(const panel of panels){
        if(!panel.view)continue;
        try{
          panel.view.start(routes.selectedIndex);
          panel.n=undefined;
        }catch{unavailable(panel);}
      }
      reset();update();
    };
  }
  for(const btn of steps)btn.onclick=()=>{
    pause();
    frame=Math.max(0,Math.min(last,frame+Number(btn.dataset.viewStep)));
    update();
  };
  scrub.oninput=()=>{pause();frame=Number(scrub.value);update();};
  progress.onchange=()=>{pause();update();};
  play.onclick=()=>{
    if(request!=null)return pause();
    if(frame===last)frame=0;
    const start=performance.now(),from=frame;
    function tick(time){
      frame=Math.min(last,from+Math.floor(Math.max(0,time-start)*fps/1000));
      update();
      if(frame===last)return pause();
      request=requestAnimationFrame(tick);
    }
    play.textContent='Pause';
    tick(start);
  };
  update();
}
