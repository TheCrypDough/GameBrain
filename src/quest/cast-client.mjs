import {roles,costume} from './costume.mjs';

export function castDesk(root,data,list,change){
  const q=k=>root.querySelector('[data-q-'+k+']');
  const at=(name,role)=>q(name+'="'+role+'"');
  const box=q('casting'),status=q('cast-status');
  const pool=new Map(),selected={},figures={};
  let cursor=list.before,viewer,revision=0;
  const monitor=document.createElement('canvas');
  const dirty=()=>roles.some(role=>selected[role]!==(list.selected?.[role]??null));
  const selection=()=>roles.some(role=>selected[role])?{...selected}:null;
  const names=()=>{
    for(const role of roles)at('role',role).textContent=data[role];
  };
  async function portraits(){
    const request=++revision;
    if(!box.open)return;
    try{
      const {viewer:make}=await import('../figure/viewer.mjs');
      if(request!==revision||!box.open)return;
      viewer??=make(monitor);
      for(const role of roles){
        const still={...costume(role,figures),motion:'still'};
        const clip=at('portrait',role);
        viewer.build(still);
        viewer.draw(still,{time:1,yaw:role==='ally'?22:-21,pitch:5,zoom:1.04,guides:false},
          {w:clip.width,h:clip.height},true);
        const brush=clip.getContext('2d');
        brush.clearRect(0,0,clip.width,clip.height);
        brush.drawImage(monitor,0,0);
        clip.hidden=false;
      }
    }catch{
      for(const role of roles)at('portrait',role).hidden=true;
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
    select.onchange=()=>{pick(role,select.value);refresh();};
  }
  q('refresh').onclick=()=>load(false);
  q('earlier').onclick=()=>load(true);
  q('restore-cast').onclick=()=>{restore();refresh();};
  box.ontoggle=portraits;
  window.addEventListener('pagehide',event=>{
    if(!event.persisted){revision++;viewer?.close();}
  });
  return {figures,dirty,selection,names};
}
