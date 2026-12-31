// Only the selected color settings reach the picture. The look's advice,
// world, private author notes and crew decisions belong in Look Studio.
export function savedColors(get,choose){
  const menu=get('grades'),refresh=get('refresh'),line=get('versions');
  const notice=get('grades-note'),earlier=get('older');
  const panel=get('chosen'),label=get('treatment'),ramp=get('ramp');
  const path=get('look').dataset.pairLook;
  const rows=new Map();
  let job,before,selected;
  const caption=item=>'v'+item.version+' · '+item.name;
  function pick(item){
    selected=item;
    menu.value=item?.id??'';
    panel.hidden=!item;
    get('full').checked=false;
    get('manual').hidden=get('match').hidden=get('limit').hidden=!!item;
    if(!item)return;
    const g=item.grade;
    get('effects').textContent='Add ink '+g.ink+'%, glow '+g.glow+'%, grain '+g.grain+'% and '+
      g.grid+' px sampling. Movies take longer. The .cube file contains color only.';
    const {width,height}=ramp,paint=ramp.getContext('2d');
    ramp.setAttribute('aria-label','Dark to light · '+item.palette.join(' '));
    item.palette.forEach((color,i)=>{
      paint.fillStyle=color;
      paint.fillRect(i*width/5,0,width/5,height);
    });
    label.textContent=caption(item)+' · '+g.tint+'% palette · '+g.color+'% saturation · '+
      g.bands+'% cel shading. Light '+g.light+', warmth '+g.warmth+', contrast '+g.contrast+'.';
  }
  const reset=()=>{
    job?.abort();job=null;
    earlier.disabled=refresh.disabled=false;
    notice.textContent='';
    pick(null);
  };
  async function load(older){
    if(job)return;
    const controller=job=new AbortController();
    notice.textContent='Opening saved colors…';
    refresh.disabled=earlier.disabled=true;
    try{
      const response=await fetch(path+'?colors='+(older?before:'latest'),{
        headers:{Accept:'application/json'},redirect:'error',signal:controller.signal});
      if(!response.ok)throw Error();
      const page=await response.json();
      if(job!==controller)return;
      before=page.before;
      if(!older)rows.clear();
      if(page.active)rows.set(page.active.id,page.active);
      for(const item of page.rows)rows.set(item.id,item);
      if(selected)rows.set(selected.id,selected);
      menu.replaceChildren(new Option('Manual light and warmth',''));
      for(const item of rows.values())
        menu.add(new Option((item.id===page.active?.id?'Project · ':'')+caption(item),item.id));
      menu.value=selected?.id??'';
      line.hidden=!rows.size;
      earlier.hidden=!before;
      refresh.textContent='Refresh colors';
      notice.textContent=!rows.size?'Save a version in Look Studio, then refresh the colors here.':
        rows.size+(rows.size===1?' version':' versions')+' available. Pick one to preview on B.';
      if(rows.size)menu.focus({preventScroll:true});
    }catch{
      if(job===controller)notice.textContent='Could not open the colors. Check your Studio session and try again.';
    }finally{
      if(job===controller){refresh.disabled=earlier.disabled=false;job=null;}
    }
  }
  refresh.onclick=()=>load(false);
  earlier.onclick=()=>load(true);
  menu.onchange=()=>{
    pick(rows.get(menu.value)??null);
    notice.textContent='';
    choose(selected);
  };
  function use(item,full){
    job?.abort();job=null;
    earlier.disabled=refresh.disabled=false;
    if(!rows.has(item.id)){
      if(!menu.options.length)menu.add(new Option('Manual light and warmth',''));
      menu.add(new Option(caption(item),item.id));
      rows.set(item.id,item);
    }
    line.hidden=false;
    pick(item);
    get('full').checked=full;
    notice.textContent='Showing this look on B. Your project selection is unchanged.';
    choose(item);
  }
  return {reset,use};
}
