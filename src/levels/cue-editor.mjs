import {actionMonitor} from './cue-player.mjs';

const key=rows=>JSON.stringify(rows.map(r=>[r.event,r.version,r.caption]));

export function editSounds(root,changed){
  const data=root.querySelector('[data-lv-sounds]');
  if(!data)return null;
  const initial=JSON.parse(data.dataset.lvSounds);
  data.remove();
  const get=id=>root.querySelector('[data-cue-'+id+']');
  const events=get('event'),choice=get('choice'),text=get('text'),preview=get('preview'),reload=get('reload');
  const titles=new Map([...events.options].map(o=>[o.value,o.textContent]));
  const assigned=new Map(initial.cues.map(c=>[c.event,c]));
  const rows=()=>[...assigned.values()].sort((a,b)=>a.event<b.event?-1:1);
  const original=key(rows());
  const requested=location.hash.startsWith('#action-sounds/')?location.hash.split('/')[1]:null;
  const apply=get('assign');
  let bank=new Map();
  const feedback=value=>{get('hint').textContent=value;};
  const monitor=actionMonitor(root,async id=>{
    const file=bank.get(id);
    if(!file?.url||file.size>5760044)throw new Error('Sound missing');
    const response=await fetch(file.url,{redirect:'error'});
    if(!response.ok||Number(response.headers.get('content-length'))!==file.size)throw new Error('Check the mix.');
    return response.arrayBuffer();
  },feedback);
  function display(){
    const row=assigned.get(events.value);
    choice.value=row?.version??'';
    text.value=row?.caption??'';
    text.placeholder=titles.get(events.value);
    text.disabled=!row;preview.disabled=!bank.get(row?.version)?.url;
    apply.hidden=!bank.get(requested)?.url||row?.version===requested;
    if(!apply.hidden)apply.textContent='Use '+bank.get(requested).title+' for '+titles.get(events.value);
    get('count').textContent=assigned.size?' · '+assigned.size+' assigned':' · Set a sound on a move or choice';
    for(const option of events.options)option.textContent=(assigned.has(option.value)?'✓ ':'')+titles.get(option.value);
    const missing=rows().filter(r=>!bank.get(r.version)?.url).map(r=>titles.get(r.event));
    feedback(missing.length?'Replace or restore missing sounds for '+missing.join(', ')+'.':
      !bank.size?'Pin a stereo mix, then refresh this list.':'');
  }
  function update(){
    root.toggleAttribute('data-sounds-changed',key(rows())!==original);
    monitor.assign(rows().map(r=>({event:r.event,clip:r.version,caption:r.caption||titles.get(r.event)})));
  }
  function catalog(list){
    bank=new Map(list.map(v=>[v.id,v]));
    for(const {version} of assigned.values())if(!bank.has(version))bank.set(version,{id:version,title:'Missing pin · '+version.slice(0,6)});
    choice.options.length=1;
    for(const v of bank.values()){
      const option=new Option(v.title,v.id);option.disabled=!v.url;choice.add(option);
    }
    display();update();
  }
  function commit(){
    const event=events.value,version=choice.value;
    const other=rows().filter(r=>r.event!==event);
    if(version){
      const ids=new Set([...other.map(r=>r.version),version]);
      const total=[...ids].reduce((n,id)=>n+(bank.get(id)?.size??44)-44,0);
      if(other.length>=8||total>5760000){
        display();feedback('Use up to 8 actions and 30 seconds of unique mixes. Clear one or reuse a shorter sound.');return;
      }
      assigned.set(event,{event,version,caption:text.value.trim()});
    }else assigned.delete(event);
    display();update();changed();
  }
  events.onchange=display;
  choice.onchange=commit;
  apply.onclick=()=>{
    if(!bank.get(requested)?.url)return;
    choice.value=requested;commit();
    if(apply.hidden)text.focus();
  };
  text.oninput=()=>{
    const row=assigned.get(events.value);
    if(row){row.caption=text.value.trim();update();changed();}
  };
  preview.onclick=()=>void monitor.preview(choice.value);
  reload.onclick=async()=>{
    reload.disabled=true;
    try{
      const res=await fetch(root.dataset.project+'/levels?mixes=1',{headers:{accept:'application/json'},redirect:'error'});
      if(!res.ok)throw new Error();
      catalog((await res.json()).catalog);
    }catch{feedback('Could not refresh sounds. Your selections are unchanged.');}
    finally{reload.disabled=false;}
  };
  if(initial.cues.length)events.value=initial.cues[0].event;
  catalog(initial.catalog);
  if(location.hash.startsWith('#action-sounds')){
    get('edit').open=true;
    requestAnimationFrame(()=>get('edit').scrollIntoView({block:'center'}));
  }
  return rows;
}
