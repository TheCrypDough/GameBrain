export function description({version,full,light,warmth}){
  return version?(full?'Full look v':'Look v')+version.version+' · '+version.name:
    'Light '+light+' · Warmth '+warmth;
}

export const nameOf=({version,full})=>version?'v'+version.version+(full?' · Full':' · Color'):'Manual';
export const identity=({version,full})=>version?version.id+(full?'/full':'/color'):'manual';

export function movieFile({version,number,light,warmth,full},{first,until}){
  return 'shot-'+number+'_f'+first+'-f'+(until-1)+
    (version?(full?'_full-look-v':'_look-v')+version.version:'_light'+light+'_warmth'+warmth)+'.mp4';
}

// The original has a separate 96 MiB host limit. Sharing the adjusted
// budget keeps the browser ceiling the same as a single A/B review.
export function fits(movies,bytes){
  let count=0;
  for(const shot of movies.values())if(shot.scene){count++;bytes+=shot.bytes;}
  return count<4&&bytes<=96*1024*1024;
}

export function lookChoices(get,movies,{view,render,forget,apply}){
  const pane=get('alternatives'),row=get('variations'),controls=get('more');
  const menu=get('choices'),earlier=get('prior'),note=get('loading');
  const extra=get('another'),full=get('complete'),refresh=get('reload'),discard=get('drop'),take=get('bring');
  const options=new Map();
  let busy,selected,job,before,started;
  const selection=()=>options.get(menu.value);
  const already=()=>{
    const version=selection();
    return version&&movies.has(identity({version,full:full.checked}));
  };
  function status(){
    const active=movies.get(selected)?.scene;
    const ready=!job&&!busy;
    extra.textContent=already()?'Show this look':'Render this look';
    extra.disabled=!ready||!selection();
    earlier.disabled=refresh.disabled=menu.disabled=full.disabled=!ready;
    get('using').hidden=discard.hidden=take.hidden=!active||selected===started;
    if(active)get('using').textContent='Use on B takes '+description(active)+' back to the frame and closes these previews. Keep any clips you want first.';
    discard.disabled=take.disabled=busy;
    for(const button of row.children){
      button.disabled=busy;
      button.setAttribute('aria-pressed',String(selected===button.dataset.choice));
    }
  }
  function buttons(){
    row.replaceChildren();
    for(const [key,{scene}] of movies)if(scene){
      const button=document.createElement('button');
      button.type='button';button.className='quiet';
      const name=document.createElement('strong');
      name.textContent=scene.version?.name??'Manual';
      const mode=document.createElement('span');
      mode.textContent=scene.version?nameOf(scene):'Light '+scene.light+' · Warmth '+scene.warmth;
      button.append(name,mode);
      if(scene.version){
        const colors=document.createElement('canvas');
        colors.width=150;colors.height=4;
        colors.setAttribute('aria-hidden','true');
        const brush=colors.getContext('2d');
        scene.version.palette.forEach((color,i)=>{
          brush.fillStyle=color;brush.fillRect(30*i,0,30,4);
        });
        button.append(colors);
      }
      button.title=description(scene);
      button.dataset.choice=key;
      button.onclick=()=>{if(!busy&&key!==selected)view(key);};
      row.append(button);
    }
    row.hidden=row.children.length<2;
    status();
  }
  function sync(key,locked){
    selected=key;busy=locked;
    pane.hidden=!movies.size;
    status();
  }
  async function load(older=false){
    if(job||!pane.open)return;
    const controller=job=new AbortController();
    note.textContent='Opening saved looks…';
    status();
    try{
      const path=get('look').dataset.pairLook;
      const res=await fetch(path+'?colors='+(older?before:'latest'),{
        headers:{Accept:'application/json'},redirect:'error',signal:controller.signal});
      if(!res.ok)throw Error();
      const page=await res.json();
      if(job!==controller)return;
      const prior=menu.value;
      before=page.before;
      if(!older)options.clear();
      if(page.active)options.set(page.active.id,page.active);
      for(const item of page.rows)options.set(item.id,item);
      menu.replaceChildren();
      for(const item of options.values())
        menu.add(new Option('v'+item.version+' · '+item.name,item.id));
      if(options.has(prior))menu.value=prior;
      else menu.value=[...options.keys()].find(id=>id!==movies.get(started)?.scene?.version?.id)??menu.value;
      controls.hidden=!options.size;
      earlier.hidden=!before;
      note.textContent=options.size?'':'Save a version in Look Studio first, then refresh here.';
    }catch{
      if(job===controller)note.textContent='Could not open the list. Check your Studio session and refresh.';
    }finally{
      if(job===controller){job=null;status();}
    }
  }
  pane.ontoggle=()=>{if(pane.open&&!pane.hidden&&!options.size)load();};
  refresh.onclick=()=>load();
  earlier.onclick=()=>load(true);
  full.onchange=menu.onchange=status;
  extra.onclick=()=>{
    if(extra.disabled||busy)return;
    const version=selection(),scene={...movies.get(started).scene,version,full:full.checked};
    if(already())view(identity(scene));
    else render(scene);
  };
  discard.onclick=()=>{if(!busy&&selected&&selected!==started&&movies.get(selected)?.scene)forget(selected,started);};
  take.onclick=()=>{if(!busy&&selected&&selected!==started&&movies.get(selected)?.scene)apply(movies.get(selected).scene);};
  return {
    sync,buttons,
    begin(key){started=key;},
    reset(){
      job?.abort();job=selected=started=null;
      options.clear();menu.replaceChildren();row.replaceChildren();
      row.hidden=controls.hidden=earlier.hidden=pane.hidden=true;
      pane.open=false;note.textContent='';full.checked=true;
    }
  };
}
