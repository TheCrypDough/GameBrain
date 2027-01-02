// The game receives the public conversation only. Crew notes are displayed
// in the private review panel and never passed to the renderer.
export function rehearsal(root,path,request,issue){
  const panel=root.querySelector('[data-cast-run]');
  if(!panel)return;
  const el=key=>panel.querySelector('[data-cr-'+key+']');
  const dialog=panel.querySelector('[data-trip]');
  const source=el('source'),save=el('save'),report=el('report');
  document.body.append(dialog);
  let play,busy=false;
  function lines(node,rows){
    const list=document.createElement('dl');
    for(const {label,text,by} of rows){
      const field=document.createElement('dt');
      field.textContent=label+' · '+by;
      const copy=document.createElement('dd');
      copy.dir='auto';
      copy.textContent=text;
      list.append(field,copy);
    }
    node.replaceChildren(list);
  }
  function changed(){
    delete save.dataset.stamp;
    el('review').hidden=true;
    report.textContent='';
  }
  source.onchange=changed;
  async function handle(accept){
    if(busy||accept&&!save.dataset.stamp)return;
    busy=true;
    panel.inert=true;
    panel.setAttribute('aria-busy','true');
    report.textContent=accept?'Saving a private character and visit…':'Reading the selected crew replies…';
    try{
      if(accept){
        const value=await request(path+'/rehearse',{source:source.value,stamp:save.dataset.stamp});
        const id=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
        if(!['workflow','output','visit'].every(key=>typeof value?.[key]==='string'&&id.test(value[key])))
          throw new Error('Studio could not confirm this save. Retry to reopen the same result.');
        location.assign(panel.dataset.castRun+'/landscape?visit='+value.visit);
        return;
      }
      changed();
      const proposal=await request(path+'/lineups?rehearse='+encodeURIComponent(source.value));
      const {game,notes,rules,stamp,author,behavior}=proposal;
      el('heading').textContent=game.guest.graph.name;
      el('credit').textContent='Character step '+author+(behavior?' · Behavior step '+behavior:' · Studio behavior')+
        ' · Studio stand-in and starter terrain';
      lines(el('card'),notes);
      lines(el('rules'),rules);
      el('review').hidden=false;
      if(!play){
        const {studioTrip}=await import('../landscape/studio-trip.mjs');
        play=studioTrip(dialog);
      }
      play(game);
      save.dataset.stamp=stamp;
      report.textContent='Private preview. The crew’s contributions remain proposals until you decide what to save.';
    }catch(error){
      issue(report,error);
      if(!save.dataset.stamp&&!el('review').hidden)
        report.textContent='The 3D view could not start. Try a browser with WebGL 2. Your replies are unchanged.';
    }finally{
      panel.inert=false;
      panel.removeAttribute('aria-busy');
      busy=false;
      save.disabled=!save.dataset.stamp;
    }
  }
  el('try').onclick=()=>handle(false);
  save.onclick=()=>handle(true);
  dialog.addEventListener('close',()=>{
    el('try').focus({preventScroll:true});
    el('review').scrollIntoView({block:'nearest'});
  });
}
