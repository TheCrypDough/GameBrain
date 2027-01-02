import {assetCodes} from '../references/codes.mjs';
import {screenplayLimits as limits} from './format.mjs';

const label=({code,revision})=>code+(revision?' v'+revision:'');
const tidy=text=>text.normalize('NFKC').toLowerCase().trim();

// Stage every change before touching any scene. A revision is part of the
// selection. Never overwrite a different instruction for an existing code.
export function stageMarks(scenes,indices,selected){
  const changes=[];
  let size=0;
  for(const [i,scene] of scenes.entries()){
    size+=scene.heading.length+scene.body.length+scene.notes.length;
    if(!indices.has(i))continue;
    const existing=assetCodes(scene.notes),add=[];
    for(const item of selected){
      const matches=existing.filter(x=>x.code===item.code);
      if(matches.some(x=>x.revision!==item.revision))
        return {error:'Scene '+(i+1)+' already has another version of '+item.code+'. Check the note or leave out this scene.'};
      if(!matches.length)add.push(label(item));
    }
    if(!add.length)continue;
    const before=scene.notes;
    const next=before+(before&&!before.endsWith('\n')?'\n':'')+add.join(' · ');
    if(next.length>limits.notes)return {error:'Scene '+(i+1)+' needs more space in its private notes.'};
    size+=next.length-before.length;
    changes.push({scene,before,next});
  }
  if(size>limits.total)return {error:'The screenplay is full. Make room before adding codes.'};
  if(!changes.length)return {error:'These codes are already in the selected notes.'};
  return {changes};
}

export function markAssets({get,url,active,scenes,notes,changed}){
  const panel=get('assets'),query=panel.querySelector('input[type=search]'),list=get('asset-list');
  const sceneMenu=get('asset-scenes'),targets=sceneMenu.querySelector('div');
  const selection=get('asset-selection'),follow=get('asset-follow'),apply=get('asset-apply');
  const status=panel.querySelector('[role=status]'),undo=get('unmark');
  const chosen=new Map(),indices=new Set();
  let source,assets=[],lookup,ready=false,last;
  function choice(text,meta,on,change){
    const row=document.createElement('label'),box=document.createElement('input'),body=document.createElement('span');
    box.type='checkbox';box.checked=on;
    box.onchange=()=>{change(box.checked);count();};
    body.textContent=text;
    if(meta){
      const detail=document.createElement('small');
      detail.textContent=meta;
      body.append(detail);
    }
    row.append(box,body);
    return row;
  }
  function count(){
    const n=indices.size;
    sceneMenu.querySelector('summary').textContent=n===1?'Scene '+([...indices][0]+1)+' · Change scenes':n+' scenes · Change scenes';
    apply.disabled=!ready||!chosen.size||!n;
    apply.textContent=chosen.size?'Add to '+n+(n===1?' scene':' scenes'):'Add to notes';
    selection.replaceChildren(...[...chosen.values()].map(item=>{
      const remove=document.createElement('button');
      remove.type='button';
      const name=item.name+' / '+item.state+' · '+(follow.checked?item.code:label(item));
      remove.textContent=name+'\u00a0×';
      remove.className='quiet';
      remove.setAttribute('aria-label','Remove '+name);
      remove.onclick=()=>{
        chosen.delete(item.code);count();
        if(ready)draw();
        query.focus();
      };
      return remove;
    }));
    if(ready)status.textContent='';
  }
  function draw(){
    const key=tidy(query.value);
    const found=assets.filter(a=>tidy([a.name,a.state,a.role,a.code,a.status].join(' ')).includes(key));
    list.replaceChildren(...found.slice(0,60).map(item=>choice(item.name+' / '+item.state,
      [item.role,label(item),item.status].join(' · '),chosen.has(item.code),
      on=>on?chosen.set(item.code,item):chosen.delete(item.code))));
    if(found.length>60)list.append('Showing 60 of '+found.length+'. Type a name or variant to narrow the list.');
    if(!found.length)list.append(assets.length?'No matching assets.':'Add your first asset in the register, then refresh here.');
    list.scrollTop=0;
  }
  async function load(){
    lookup?.abort();
    const request=lookup=new AbortController();
    const previous=[...chosen.values()];
    ready=false;count();
    list.replaceChildren();status.textContent='Opening the asset register…';
    try{
      const result=await fetch(url+'?assets=1',{redirect:'error',
        headers:{accept:'application/json'},signal:AbortSignal.any([request.signal,AbortSignal.timeout(14000)])});
      if(!result.ok)throw new Error();
      const data=await result.json();
      if(request.signal.aborted||!panel.open)return;
      assets=data.assets;
      const stale=previous.some(p=>!assets.some(a=>a.code===p.code&&a.revision===p.revision&&a.status===p.status));
      if(stale)chosen.clear();
      ready=true;draw();count();
      if(stale)status.textContent='A chosen asset changed. Select the versions again.';
    }catch{
      if(!request.signal.aborted)status.textContent='Could not open the register. Check your sign-in, then refresh.';
    }
  }
  get('mark-assets').onclick=()=>{
    source=active();
    chosen.clear();indices.clear();
    indices.add(scenes.indexOf(source));
    query.value='';follow.checked=false;sceneMenu.open=false;
    targets.replaceChildren(...scenes.map((s,i)=>choice((i+1)+' · '+(s.heading||'Untitled scene'),'',s===source,
      on=>on?indices.add(i):indices.delete(i))));
    panel.showModal();
    load();
  };
  get('asset-refresh').onclick=load;
  query.oninput=()=>{if(ready)draw();};
  follow.onchange=count;
  get('asset-close').onclick=()=>panel.close();
  panel.onclose=()=>{if(!panel.open)lookup?.abort();};
  apply.onclick=()=>{
    if(apply.disabled)return;
    if(active()!==source){
      status.textContent='The current scene changed. Reopen Mark assets.';
      return;
    }
    const items=[...chosen.values()].map(({code,revision})=>({code,revision:follow.checked?0:revision}));
    const {changes,error}=stageMarks(scenes,indices,items);
    if(error){status.textContent=error;return;}
    for(const {scene,next} of changes)scene.notes=next;
    last=changes;undo.hidden=false;
    get('mark-status').textContent='Marked '+changes.length+(changes.length===1?' scene':' scenes')+' · Unsaved';
    panel.close();
    changed('Updated private notes in '+changes.length+(changes.length===1?' scene.':' scenes.')+' Save the script to keep the codes.');
    if(changes.some(x=>x.scene===source))notes.closest('details').open=true;
    undo.focus({preventScroll:true});
  };
  undo.onclick=()=>{
    if(!last)return;
    if(last.some(({scene,next})=>!scenes.includes(scene)||scene.notes!==next)){
      get('mark-status').textContent='These notes changed. Review them manually or restore the previous text before undoing.';
      return;
    }
    for(const {scene,before} of last)scene.notes=before;
    last=null;undo.hidden=true;
    get('mark-status').textContent='Last marks undone';
    changed('Removed the latest asset marks. Your earlier notes are intact.');
    get('mark-assets').focus();
  };
}
