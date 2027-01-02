// A Studio-owned game consumes a temporary playback copy. Closing the
// dialog releases the copy, the game's event listener and every result.
export function playTake(page,stop){
  const dialog=page.querySelector('[data-take-trial]');
  const get=k=>dialog.querySelector('[data-trial-'+k+']');
  const host=get('host'),status=get('status'),add=get('add'),save=get('save'),again=get('again');
  const record=get('record');
  let current;
  function close(){
    if(!current)return;
    current.job.abort();
    host.replaceChildren();
    if(current.url)URL.revokeObjectURL(current.url);
    record.replaceChildren();
    save.hidden=add.hidden=again.hidden=true;
    save.disabled=false;
    current=null;
  }
  function line(move){
    return (move.reason==='ended'?'Watched':'Skipped')+(move.muted?' on mute':'')+' · '+move.action+' · '+move.result;
  }
  function report(trial,move){
    trial.moves.set(move.reason,move);
    record.replaceChildren();
    for(const item of trial.moves.values()){
      const row=document.createElement('span');
      row.textContent=line(item);
      record.append(row);
    }
    const watched=trial.moves.get('ended'),skip=trial.moves.get('skipped');
    if(!watched||!skip){
      status.textContent='Choose New run, '+(watched?'skip the opening':'watch to the end')+' and repeat the same move.';
    }else{
      status.textContent=watched.action!==skip.action?'Different moves. Try the same switch on both runs.':
        watched.result===skip.result?'Same first move and route in Signal Keeper. Check the real game separately.':
          'The same move led to different routes. Check the handoff.';
    }
    add.hidden=false;
  }
  function run(trial){
    const frame=document.createElement('iframe');
    frame.title='Signal Keeper · take rehearsal';
    frame.dataset.movie=trial.url;
    frame.src=trial.path;
    frame.addEventListener('firstmove',event=>{
      if(current===trial&&frame.isConnected)report(trial,event.detail);
    },{once:true});
    frame.onload=()=>{
      if(current!==trial||!frame.isConnected)return;
      if(!frame.contentDocument?.getElementById('action')){
        status.textContent='Cannot start Signal Keeper. Recheck the pin and your Studio sign-in.';
        return;
      }
      frame.contentDocument.getElementById('action').focus({preventScroll:true});
    };
    host.replaceChildren(frame);
    again.hidden=save.hidden=false;
    status.textContent='Start shift. '+(!trial.moves.has('ended')?'Watch the opening':'Choose Skip')+', then tap switch A.';
  }
  async function request(trial,mode){
    const offline=mode==='offline';
    try{
      const result=await fetch(trial.path,{method:'POST',body:new URLSearchParams({mode}),
        mode:'same-origin',redirect:'error',signal:trial.job.signal});
      const type=offline?'text/html':'video/mp4';
      if(!result.ok||!result.headers.get('Content-Type')?.startsWith(type))throw Error();
      const blob=await result.blob();
      if(trial!==current)return;
      const url=URL.createObjectURL(blob);
      if(offline){
        const link=document.createElement('a');
        link.download='signal-keeper-take.html';
        link.href=url;
        link.click();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
        status.textContent='Game download requested. Open the HTML file offline to play the same trim.';
      }else{
        trial.url=url;
        run(trial);
      }
    }catch{
      if(current===trial)status.textContent='Could not prepare this trim. Check the pin, your sign-in, FFmpeg and the 256 MiB source limit. Only one take can render at once.';
    }finally{
      if(current===trial)save.disabled=false;
    }
  }
  page.addEventListener('click',event=>{
    const button=event.target.closest('[data-try-take]');
    if(!button||current)return;
    const card=button.closest('[data-take]');
    const trial=current={card,path:button.dataset.tryTake,job:new AbortController(),moves:new Map()};
    stop();
    dialog.showModal();
    get('name').textContent=card.dataset.code;
    status.textContent='Preparing the trimmed opening on the Studio host…';
    request(trial,'preview');
  });
  again.onclick=()=>run(current);
  save.onclick=()=>{
    save.disabled=true;
    status.textContent='Preparing the offline game…';
    request(current,'offline');
  };
  add.onclick=()=>{
    const review=current.card.querySelector('[data-note]');
    const field=review.querySelector('[name=note]');
    const report='Signal Keeper rehearsal. '+Array.from(current.moves.values(),line).join('. ');
    const value=[field.value,report].filter(Boolean).join('\n');
    if(!field.value.includes(report)&&value.length>field.maxLength){
      status.textContent='Shorten the review note before adding both results. Nothing changed.';
      return;
    }
    if(!field.value.includes(report)){
      field.value=value;
      field.dispatchEvent(new Event('input',{bubbles:true}));
    }
    dismiss();
    review.open=true;
    field.focus({preventScroll:true});
    review.scrollIntoView({block:'center'});
  };
  function dismiss(){
    dialog.close();
    close();
  }
  get('close').onclick=dismiss;
  // Escape dispatches close asynchronously. An old event must not end a new run.
  dialog.addEventListener('close',()=>{if(!dialog.open)close()});
  window.addEventListener('pagehide',dismiss);
}
