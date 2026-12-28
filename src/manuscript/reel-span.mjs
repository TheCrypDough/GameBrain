// Apply one continuous part of a Library clip to the other two shots.
// This changes only the current form. The host checks the exact decoded
// range again when the creator requests a film.
export function continuousTake(form,controls,refresh,example){
  const group=form.querySelector('[data-continuous]');
  const message=group.querySelector('small'),fill=group.querySelector('button');
  const shots=controls.map(select=>{
    const panel=select.closest('[data-picture]');
    return {select,video:panel.querySelector('video'),from:panel.querySelector('[type=number]'),
      sound:panel.querySelector('[type=checkbox]'),length:Number(panel.querySelector('[data-clip-trim]').dataset.length)};
  });
  const [source,...others]=shots;
  const length=shots.reduce((n,shot)=>n+shot.length,0);
  const snapshot=()=>shots.map(({select,from,sound})=>({key:select.value,from:from.value,sound:sound.checked}));
  const fingerprint=()=>JSON.stringify(snapshot());
  let undo,exampleUndo,applying=false;
  const capture=()=>snapshot().map((row,i)=>({...row,muted:shots[i].video.muted}));
  function replace(targets,choices){
    applying=true;
    try{
      for(const [i,shot] of targets.entries()){
        const row=choices[i];
        shot.select.value=row.key;
        shot.from.value=row.from;
        shot.sound.checked=row.sound;
        shot.video.muted=row.muted??true;
        refresh(shot.select);
      }
    }finally{applying=false}
  }
  const reset=example?.querySelector('[data-undo-example]');
  const jump=example?.querySelector('[href="#save-rehearsal"]');
  const apply=example?.querySelector('[type=submit]');
  const report=example?.querySelector('[role=status]');
  function clearExample(){
    exampleUndo=null;
    apply.hidden=false;
    jump.hidden=true;
    reset.hidden=true;
    report.textContent='';
  }
  function useExample(key,reused){
    const before=capture();
    let first=0;
    replace(shots,shots.map((shot,i)=>{
      const from=String(first);
      first+=shot.length;
      const sound=example.dataset.sound[i]==='1';
      return {key,from,sound,muted:!sound};
    }));
    undo=null;
    exampleUndo={before,after:fingerprint()};
    apply.hidden=true;
    jump.hidden=false;
    reset.hidden=false;
    report.textContent=(reused?'Reused':'Pinned')+' in Library. Check the shots below or save a private rehearsal. Undo before editing.';
    present();
    jump.focus({preventScroll:true});
  }
  if(reset)reset.onclick=()=>{
    if(form.inert||form.querySelector('[type=submit]').disabled)return;
    present();
    if(!exampleUndo)return;
    replace(shots,exampleUndo.before);
    clearExample();
    report.textContent='Previous draft restored. The example stays pinned in Library.';
    present();
    apply.focus({preventScroll:true});
  };
  function present(){
    if(applying)return;
    if(exampleUndo&&exampleUndo.after!==fingerprint())clearExample();
    if(undo&&undo.after!==fingerprint())undo=null;
    const {select,video,from}=source;
    const clip=select.selectedOptions[0]?.dataset.clip;
    if(!clip||video.error||!video.readyState||!Number.isFinite(video.duration)||
        video.currentSrc!==new URL(clip,document.baseURI).href){
      group.hidden=true;
      return;
    }
    const limit=Math.floor(video.duration*24+.01)-length;
    if(limit<0){group.hidden=true;return}
    group.hidden=false;
    const start=from.valueAsNumber;
    fill.hidden=!from.validity.valid||start>limit;
    if(fill.hidden){
      message.textContent='To fill all three shots, start at '+(limit?'F0–F'+limit:'F0')+'.';
      return;
    }
    let next=start+source.length;
    const proposal=others.map(shot=>{
      const first=next;
      next+=shot.length;
      return {key:select.value,from:String(first),sound:false};
    });
    const ranges=proposal.map((row,i)=>'Shot '+(i+2)+' F'+row.from+'–'+(Number(row.from)+others[i].length-1)).join(' · ');
    if(undo){
      message.textContent=ranges+'. Draft only. Undo before editing.';
      fill.textContent='Undo fill';
    }else if(others.every(({select,from},i)=>select.value===proposal[i].key&&from.value===proposal[i].from)){
      group.hidden=true;
    }else{
      message.textContent=ranges+'. Replace both draft shots with this clip. They start muted.';
      fill.textContent='Fill shots 2 and 3';
    }
    return proposal;
  }
  fill.onclick=()=>{
    if(form.inert||form.querySelector('[type=submit]').disabled)return;
    const wasUndo=Boolean(undo),proposal=present();
    if(!proposal||group.hidden||wasUndo!==Boolean(undo))return;
    const changes=undo?.before??proposal;
    const before=capture().slice(1);
    replace(others,changes);
    undo=wasUndo?null:{before,after:fingerprint()};
    present();
  };
  return {present,useExample};
}
