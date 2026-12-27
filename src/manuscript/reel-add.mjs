import {cameraView} from './reel-view.mjs';

// Lock all sources while receiving one pin. Only replace the requested
// pictures after Studio confirms the exact Library version.
export function wireIntake(lab,form,controls,useExample){
  const intake=lab.querySelector('[data-reel-import]');
  const camera=lab.querySelector('[data-reel-camera]');
  const example=lab.querySelector('[data-reel-example]');
  const render=form.querySelector('button[type=submit]');
  const inputs=[intake,camera,example].filter(Boolean);
  for(const input of inputs)input.closest('details').hidden=false;
  function addOption(select,row){
    const clip=row.kind==='video';
    const key=clip?'clip:'+row.id:row.id;
    const exists=[...select.options].find(option=>option.value===key);
    if(exists)return key;
    const option=new Option(row.title+' · '+row.label,key);
    if(clip){
      let group=select.querySelector('optgroup');
      if(!group){
        group=document.createElement('optgroup');
        group.label='Footage';
        select.querySelector('[value=card]').after(group);
      }
      option.dataset.clip=`/studio/library/assets/${row.assetId}/versions/${row.id}/preview`;
      if(row.camera)option.dataset.cameraClip='';
      group.append(option);
    }else{
      option.dataset.preview=intake.dataset.stills+row.id;
      select.append(option);
    }
    return key;
  }
  let receiving=false;
  async function receive(input,position,body){
    const status=input.querySelector('[role=status]');
    if(receiving)return;
    if(render.disabled){status.textContent='Wait for the current rehearsal to finish.';return}
    receiving=true;
    for(const other of inputs)other.querySelector('fieldset').disabled=true;
    form.inert=true;
    render.disabled=true;
    for(const movie of lab.querySelectorAll('video'))movie.pause();
    status.textContent='Preparing a private copy. Keep this page open.';
    const controller=new AbortController();
    const stop=input===camera?watchCamera(camera,controller,status):null;
    let row;
    try{
      const response=await fetch(input.action,{method:'POST',headers:{Accept:'application/json'},body,signal:controller.signal});
      const data=await response.json();
      if(!response.ok){status.textContent=data.error||'Check the shot and try again.';return}
      row=data;
    }catch{
      status.textContent=controller.signal.aborted?'Stopped. Your shot is unchanged. If the clip had finished, it will be in Library.':
        'Could not confirm the import. Check your connection and try again.';
      return;
    }finally{
      stop?.();
      form.inert=false;
      render.disabled=false;
      for(const other of inputs)other.querySelector('fieldset').disabled=false;
      receiving=false;
    }
    const keys=controls.map(field=>addOption(field,row));
    if(input===example){
      useExample(keys[0],row.reused);
      return;
    }
    const select=controls[position-1];
    if(select.value!==keys[position-1]||row.camera){
      select.value=keys[position-1];
      select.dispatchEvent(new Event('change',{bubbles:true}));
    }
    if(input===intake)intake.reset();
    status.textContent='';
    input.closest('details').open=false;
    const note=select.closest('[data-picture]').querySelector('[data-pin-note]');
    note.textContent=(row.reused?'Reused':'Pinned')+' in Library. '+
      (row.kind==='video'?(row.audio?'Sound is available.':'Silent clip.'):'');
    select.focus({preventScroll:true});
    select.closest('fieldset').scrollIntoView({block:'start'});
  }
  if(camera)chooseCamera(camera,receive);
  if(example)example.onsubmit=event=>{
    event.preventDefault();
    if(example.querySelector('[data-undo-example]').hidden)receive(example,null,new URLSearchParams());
  };
  if(!intake)return;
  intake.addEventListener('submit',event=>{
    event.preventDefault();
    const status=intake.querySelector('[role=status]');
    const file=intake.querySelector('[type=file]').files[0];
    const ext=file?.name.match(/[.](mp4|mov|webm|png|jpe?g)$/iu)?.[1].toLowerCase();
    if(!ext||!file.size){status.textContent='Choose an MP4, MOV, WebM, PNG or JPEG.';return}
    if(file.size>128*1024*1024){status.textContent='Choose a file up to 128 MiB.';return}
    const body=new FormData();
    body.append('title',intake.elements.title.value);
    body.append('media',file,'source.'+ext);
    receive(intake,Number(intake.querySelector('select').value),body);
  });
}

function chooseCamera(camera,receive){
  const {take,shot,from}=camera.elements;
  const info=camera.querySelector('#camera-span'),submit=camera.querySelector('[type=submit]');
  const marks=[...camera.querySelectorAll('[data-mark]')];
  const monitor=cameraView(camera),slider=camera.querySelector('[data-find-frame]');
  const safe=camera.querySelector('[data-before-control]'),warning=camera.querySelector('[data-control-warning]');
  slider.oninput=()=>{from.value=slider.value;update()};
  function update(){
    const {frames,marks:points,route}=take.selectedOptions[0].dataset;
    const count=Number(shot.selectedOptions[0].dataset.count),limit=Number(frames)-count;
    from.max=String(Math.max(0,limit));
    for(const [i,n] of points.split(',').entries()){
      const button=marks[i];
      button.disabled=Number(n)>limit;
      button.setAttribute('aria-pressed',String(Number(n)===from.valueAsNumber));
      button.onclick=()=>{from.value=n;update()};
    }
    const first=from.valueAsNumber;
    submit.disabled=limit<0||!from.validity.valid;
    const control=Number(points.split(',')[2]);
    slider.max=from.max;
    slider.disabled=limit<=0;
    slider.value=from.value||'0';
    safe.disabled=count>control;
    safe.onclick=()=>{from.value=String(control-count);update()};
    warning.hidden=submit.disabled||first+count<=control;
    warning.textContent=warning.hidden?'':'Route '+route+' starts at F'+control+'. '+
      (safe.disabled?'A shorter shot can hide the outcome.':'For a playable opening, try ending just before the choice.');
    monitor(submit.disabled?null:first,count);
    info.textContent=limit<0?'This shot needs '+count+' frames. The scene has '+frames+'. Choose a shorter shot.':
      !from.validity.valid?'Start between F0 and F'+limit+' so all '+count+' frames fit.':
      'F'+first+'–'+(first+count-1)+' of '+frames+' · '+count+' frames · Film route '+route;
  }
  take.onchange=()=>{from.value='0';update()};
  shot.onchange=from.oninput=update;
  window.addEventListener('pageshow',update);
  update();
  camera.addEventListener('submit',event=>{
    event.preventDefault();
    update();
    if(submit.disabled)return;
    const body=new URLSearchParams(new FormData(camera));
    body.set('review',take.selectedOptions[0].dataset.review);
    receive(camera,Number(shot.value),body);
  });
}

function watchCamera(camera,controller,status){
  const panel=camera.querySelector('[data-filming]'),progress=panel.querySelector('progress');
  panel.hidden=false;
  progress.removeAttribute('value');
  const stop=panel.querySelector('[data-stop-camera]');
  stop.onclick=()=>controller.abort();
  const url=new URL(camera.action);
  url.pathname=url.pathname.slice(0,-'camera'.length)+'progress';
  let timer;
  async function poll(){
    try{
      const res=await fetch(url,{cache:'no-store',signal:controller.signal});
      const tick=res.ok&&await res.json();
      if(tick&&!controller.signal.aborted){
        progress.max=tick.total;
        progress.value=tick.done;
        status.textContent=tick.done===tick.total?'Checking the clip…':'Filming frame '+(tick.done+1)+' of '+tick.total+'…';
      }
    }catch{/* Only the camera response can confirm a pin. */}
    if(!controller.signal.aborted)timer=setTimeout(poll,640);
  }
  timer=setTimeout(poll,300);
  return ()=>{
    clearTimeout(timer);
    panel.hidden=true;
    stop.onclick=null;
    controller.abort();
  };
}
