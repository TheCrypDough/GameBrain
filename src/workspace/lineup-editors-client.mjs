export function lineupEditors(root,path,request,issue){
  const box=root.querySelector('[data-le-lineup]');
  const save=box?.querySelector('[data-le-save]');
  const jump=box?.querySelector('[data-le-jump]');
  if(jump)box.querySelector('[data-le-go]').addEventListener('click',()=>{
    const step=box.querySelector('[data-le-row="'+jump.value+'"]');
    step.focus({preventScroll:true});
    step.scrollIntoView({block:'start'});
  });
  if(!save)return;
  const all=box.querySelector('[data-le-all]');
  const info=box.querySelector('[data-le-info]');
  const error=box.querySelector('[data-le-error]');
  const picks=[...box.querySelectorAll('[data-le-pick]')];
  const selected=()=>picks.filter(el=>el.checked);
  function update(busy=false){
    const count=selected().length;
    for(const el of [...picks,all])el.disabled=busy;
    all.checked=count===picks.length;
    all.indeterminate=!!count&&!all.checked;
    save.disabled=busy||!count;
    save.textContent=count?'Save '+count+' private assignment'+(count===1?'':'s'):'Save private assignments';
    info.textContent=busy?'Saving…':'';
  }
  for(const el of picks)el.addEventListener('change',()=>update());
  all.addEventListener('change',()=>{
    for(const el of picks)el.checked=all.checked;
    update();
  });
  save.addEventListener('click',async()=>{
    if(save.disabled)return;
    const steps=selected().map(el=>[Number(el.dataset.lePick),el.value]);
    update(true);
    error.textContent='';
    try{
      await request(path+'/lineups',{kind:'editor-drafts',lineup:box.dataset.leLineup,steps});
      const url=location.pathname+location.search+'#editor-step-'+steps[0][0];
      // A hash-only navigation would keep the unsaved assignments on screen.
      history.replaceState(history.state,'',url);
      location.reload();
    }catch(err){
      update();
      issue(error,err);
    }
  });
  addEventListener('pageshow',()=>update());
  update();
}
