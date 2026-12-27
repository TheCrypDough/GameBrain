// Keep the three unsaved selections on the page. An upload creates one
// private pin, not a rehearsal or a change to the chapter or its approval.
export function wireIntake(lab,form,controls){
  const intake=lab.querySelector('[data-reel-import]');
  if(!intake)return;
  const drawer=intake.closest('details'),status=intake.querySelector('[role=status]');
  const picker=intake.querySelector('[type=file]'),fields=intake.querySelector('fieldset');
  const render=form.querySelector('button[type=submit]');
  drawer.hidden=false;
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
      group.append(option);
    }else{
      option.dataset.preview=intake.dataset.stills+row.id;
      select.append(option);
    }
    return key;
  }
  let receiving=false;
  intake.addEventListener('submit',async event=>{
    event.preventDefault();
    if(receiving)return;
    if(render.disabled){status.textContent='Wait for the current rehearsal to finish.';return}
    const file=picker.files[0];
    const ext=file?.name.match(/[.](mp4|mov|webm|png|jpe?g)$/iu)?.[1].toLowerCase();
    if(!ext||!file.size){status.textContent='Choose an MP4, MOV, WebM, PNG or JPEG.';return}
    if(file.size>128*1024*1024){status.textContent='Choose a file up to 128 MiB.';return}
    const position=Number(intake.querySelector('select').value);
    const select=controls[position-1];
    const body=new FormData();
    body.append('title',intake.elements.title.value);
    body.append('media',file,'source.'+ext);
    receiving=true;
    fields.disabled=true;
    form.inert=true;
    render.disabled=true;
    for(const movie of lab.querySelectorAll('video'))movie.pause();
    status.textContent='Preparing a private copy. Keep this page open.';
    let row;
    try{
      const response=await fetch(intake.action,{method:'POST',headers:{Accept:'application/json'},body});
      const data=await response.json();
      if(!response.ok){status.textContent=data.error||'Choose the file again.';return}
      row=data;
    }catch{
      status.textContent='Could not confirm the import. Check your connection and try again.';
      return;
    }finally{
      form.inert=false;
      render.disabled=false;
      fields.disabled=false;
      receiving=false;
    }
    const keys=controls.map(field=>addOption(field,row));
    if(select.value!==keys[position-1]){
      select.value=keys[position-1];
      select.dispatchEvent(new Event('change',{bubbles:true}));
    }
    intake.reset();
    status.textContent='';
    drawer.open=false;
    const note=select.closest('[data-picture]').querySelector('[data-pin-note]');
    note.textContent=(row.reused?'Reused':'Pinned')+' in Library. '+
      (row.kind==='video'?(row.audio?'Sound is available.':'Silent clip.'):'');
    select.focus({preventScroll:true});
    select.closest('fieldset').scrollIntoView({block:'start'});
  });
}
