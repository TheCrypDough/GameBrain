import {roles,costume} from './costume.mjs';

export function castDesk(root,data,list,change){
  const q=k=>root.querySelector('[data-q-'+k+']');
  const at=(name,role)=>q(name+'="'+role+'"');
  const box=q('casting'),status=q('cast-status');
  const pool=new Map(),selected={},figures={};
  const offer=root.querySelector('[data-recast]');
  const reset=offer?.querySelector('[data-recast-undo]');
  const choices=offer?[...offer.querySelectorAll('[data-recast-role]')]:[];
  const history=[];
  function casting(){
    if(!offer)return;
    reset.hidden=!history.length;
    const assigned=[];
    for(const button of choices){
      const role=button.dataset.recastRole;
      const active=selected[role]===offer.dataset.recast;
      button.setAttribute('aria-pressed',active);
      button.disabled=active;
      if(active)assigned.push(data[role]);
    }
    const note=offer.querySelector('[data-recast-message]');
    const text=assigned.length?'Playing '+assigned.join(' · ')+(dirty()?'. Save as new to keep the change.':'.'):
      'Choose a part to rehearse. Each part can have its own appearance.';
    if(text!==note.textContent)note.textContent=text;
  }
  let cursor=list.before,viewer,revision=0;
  const monitor=document.createElement('canvas');
  const drawn=new Map();
  const dirty=()=>roles.some(role=>selected[role]!==(list.selected?.[role]??null));
  const selection=()=>list.selected?.keeper||roles.some(role=>selected[role])?{...selected}:null;
  const names=()=>{
    for(const role of roles)at('role',role).textContent=data[role];
    casting();
  };
  async function portraits(){
    const request=++revision;
    if(!box.open&&!offer)return;
    try{
      if(!viewer){
        const {viewer:make}=await import('../figure/viewer.mjs');
        if(request!==revision||!box.open&&!offer)return;
        viewer=make(monitor);
      }
      for(const role of roles){
        // An immutable take always has the same outfit. On a recast,
        // repaint just that role in the same turn as its label.
        if(drawn.get(role)===selected[role])continue;
        const still={...costume(role,figures),motion:'still'};
        const clip=at('portrait',role);
        viewer.build(still);
        viewer.draw(still,{time:1,yaw:role==='ally'?22:-21,pitch:5,zoom:1.04,guides:false},
          {w:clip.width,h:clip.height},true);
        const brush=clip.getContext('2d');
        brush.clearRect(0,0,clip.width,clip.height);
        brush.drawImage(monitor,0,0);
        clip.hidden=false;
        const thumbnail=offer?.querySelector('[data-recast-role="'+role+'"] canvas');
        if(thumbnail){
          const copy=thumbnail.getContext('2d');
          copy.clearRect(0,0,thumbnail.width,thumbnail.height);
          copy.drawImage(clip,0,0);
          thumbnail.hidden=false;
        }
        drawn.set(role,selected[role]);
      }
    }catch{
      drawn.clear();
      for(const role of roles)at('portrait',role).hidden=true;
      for(const button of choices)button.querySelector('canvas').hidden=true;
      status.textContent='Previews need WebGL. You can still choose saved performances.';
    }
  }
  function pick(role,id){
    selected[role]=id||null;
    const source=at('performance',role);
    source.hidden=!id;
    if(id){
      figures[role]=pool.get(id).figure;
      source.href=root.dataset.project+'/actors/'+id;
    }else{
      delete figures[role];source.removeAttribute('href');
    }
    at('cast',role).value=id??'';
  }
  function refresh(){
    q('restore-cast').hidden=!dirty();
    portraits();change();
  }
  function add(options){
    for(const row of options)pool.set(row.id,row);
    for(const role of roles){
      const select=at('cast',role);
      select.replaceChildren(new Option('Game default',''));
      for(const {id,name,version} of pool.values())select.add(new Option(name+' · v'+version,id));
      select.value=selected[role]??'';
    }
    q('earlier').hidden=!cursor;
  }
  function restore(){
    for(const role of roles)pick(role,list.selected?.[role]);
  }
  async function load(older){
    const buttons=[q('earlier'),q('refresh')];
    for(const button of buttons)button.disabled=true;
    status.textContent='Looking for saved performances…';
    try{
      const response=await fetch(root.dataset.project+'/levels?questPlayers='+(older?cursor:'start'),
        {redirect:'error',headers:{accept:'application/json'}});
      if(!response.ok)throw new Error();
      const {options,before}=await response.json();
      cursor=before;
      add(options);
      status.textContent=pool.size?'Performances available · '+pool.size:'Save a performance in this project first.';
    }catch{
      status.textContent='Could not load more performances. Your cast is unchanged.';
    }finally{
      for(const button of buttons)button.disabled=false;
    }
  }
  add(list.options);restore();names();
  for(const role of roles){
    const select=at('cast',role);
    select.onchange=()=>{history.length=0;pick(role,select.value);refresh();};
  }
  q('refresh').onclick=()=>load(false);
  q('earlier').onclick=()=>load(true);
  q('restore-cast').onclick=()=>{history.length=0;restore();refresh();};
  if(offer){
    portraits();
    for(const button of choices)button.onclick=()=>{
      const role=button.dataset.recastRole;
      history.push({role,previous:selected[role]});
      pick(role,offer.dataset.recast);refresh();
    };
    reset.onclick=()=>{
      const last=history.pop();
      if(last){pick(last.role,last.previous);refresh();}
    };
  }
  box.ontoggle=portraits;
  window.addEventListener('pagehide',event=>{
    if(!event.persisted){revision++;viewer?.close();}
  });
  return {figures,dirty,selection,names};
}
