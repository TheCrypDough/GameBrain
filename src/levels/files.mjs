import {colorControls} from './color-client.mjs';
import {photoDesk} from './photo-client.mjs';
import {directLevel} from './direction-client.mjs';
import {editHints} from './hint-editor.mjs';
import {editSounds} from './cue-editor.mjs';
// The map editors and the household share the same version and release path.
// Exercise the same control as a manual edit, including its history,
// play-state checks and dirty flag. Never submit a Canvas sentence.
function tryAdvice(root,data){
  const panel=root.querySelector('[data-lv-advice]');
  if(!panel)return;
  const status=panel.querySelector('[role=status]'),undo=new Map();
  const [attribute,event]=data.genre==='quest'?['q-field','input']:data.genre==='life'?['life-key','input']:
    data.genre==='voxel'?['vx-option','change']:['lv-setting','change'];
  let changing=false;
  const entries=[...panel.querySelectorAll('[data-lv-try]')].map(button=>{
    const {lvTry:key,value,title}=button.dataset;
    const field=root.querySelector('[data-'+attribute+'="'+key+'"]');
    return {button,field,key,value,title};
  });
  function refresh(){
    for(const {button,field,key,value,title} of entries){
      const current=String(data[key]),last=undo.get(key);
      const selected=current===value;
      const revert=selected&&last?.button===button;
      if(last&&current!==last.value)undo.delete(key);
      button.disabled=!field||field.disabled||selected&&!revert;
      const [name,unit]=title.split(' · ');
      const target=revert?last.before:value;
      const label=(revert?'Undo · ':selected?'In use · ':'Try · ')+name+' '+target+(unit?' '+unit:'');
      if(button.textContent!==label)button.textContent=label;
    }
  }
  for(const {button,field,key,value,title} of entries)button.onclick=()=>{
    const current=String(data[key]),last=undo.get(key);
    const revert=current===value&&last?.button===button;
    const next=revert?last.before:value;
    if(!field||field.disabled||current===next)return refresh();
    field.value=next;
    if(field.value!==next){
      field.value=current;
      status.textContent='Choose another value in the editor.';
      return;
    }
    changing=true;
    try{field.dispatchEvent(new Event(event,{bubbles:true}));}
    finally{changing=false;}
    if(String(data[key])!==next)return refresh();
    if(revert)undo.delete(key);
    else undo.set(key,{button,before:current,value});
    refresh();
    status.textContent=title.split(' · ')[0]+' · '+current+' → '+next+'. Play again to compare.';
  };
  // Reconcile the buttons after typing, import, or the editor's own Undo.
  root.addEventListener(event,evt=>{
    if(changing)return;
    for(const {field,key} of entries)if(evt.target===field)undo.delete(key);
    refresh();
  });
  root.addEventListener('click',refresh);
  panel.addEventListener('toggle',refresh);
  refresh();
  return ()=>{undo.clear();refresh()};
}

export function connectLevel(root,{data,team,previous,workflow,readLevel,pack,unpack,sync,fail,dirty,before,pause,photograph,imported,carry,casting,story,travelers,soundChange=sync}){
  const path=root.dataset.project+'/levels';
  if(root.hasAttribute('data-level-photo'))photoDesk(root,data.genre??'platformer',pause,fail,photograph);
  const importedAdvice=tryAdvice(root,data);
  const sounds=editSounds(root,soundChange,data,pause);
  const hints=editHints(root,soundChange);
  const color=colorControls(root,soundChange);
  const el=key=>root.querySelector('[data-lv-'+key+']');
  const status=el('status'),error=el('error');
  const quest=data.genre==='quest',island=data.genre==='voxel',life=data.genre==='life',shooter=data.genre==='shooter',stealth=data.genre==='stealth';
  let busy=false,pending,leaving=false;
  async function request(url,body){
    const res=await fetch(url,{redirect:'error',headers:{accept:'application/json'},
      ...(body&&{method:'POST',body:new URLSearchParams({data:JSON.stringify(body)})})});
    const result=await res.json();
    if(!res.ok)throw new Error(result.error||'Reopen this project.');
    return result;
  }
  directLevel(root,previous,request,pause);
  async function save(fork){
    if(busy)return;
    before?.();
    try{
      const production=root.querySelector('[data-keep-piece]:checked')?.value;
      const draft={production,previous:fork?null:previous,copied:fork?previous:null,workflow,sources:team.selected(),data:readLevel(data)};
      if(casting)draft.actor=casting.selection();
      if(story)draft.scenePin=story();
      if(travelers)draft.questCast=travelers();
      if(sounds)draft.sounds=sounds();
      if(hints)draft.playHints=hints();
      if(color)draft.color=color();
      const key=JSON.stringify(draft);
      if(key!==pending?.key)pending={key,id:crypto.randomUUID()};
      busy=true;root.inert=true;pause();
      status.textContent='Saving…';error.textContent='';
      const result=await request(path,{id:pending.id,...draft});
      if(result?.id!==pending.id)throw new Error('Unexpected save receipt. Keep this draft and try again.');
      carry?.(result.id);
      leaving=true;
      location.assign(path+'/'+result.id);
    }catch(e){busy=false;root.inert=false;sync();fail(e.message);}
  }
  if(el('save'))el('save').onclick=()=>save(false);
  if(el('fork'))el('fork').onclick=()=>save(true);
  if(el('stop')){
    const frame=()=>{
      for(const link of root.querySelectorAll('[data-lv-film-as]')){
        const url=new URL(link.href);
        url.searchParams.set('stop',el('stop').value);
        link.href=url.href;
      }
    };
    el('stop').onchange=frame;frame();
  }
  if(el('pin'))el('pin').onclick=async()=>{
    if(busy||dirty()||!previous)return;
    busy=true;root.inert=true;pause();
    const note=el('set-status');
    note.textContent='Keeping the 3D set in the private Library…';
    try{
      await request(path+'/'+previous+'/set',{level:previous});
      el('pin').remove();el('stage').hidden=false;
      if(el('film-cast'))el('film-cast').hidden=false;
      note.textContent=el('film-cast')?'Set pinned. Start with a cast member or open the set with a stand-in.':
        'Set pinned. Start a film with the saved geometry and a stand-in.';
    }catch(error){note.textContent=error.message;}
    finally{busy=false;root.inert=false;if(!el('stage').hidden)el('stage').focus();}
  };
  if(el('build'))el('build').onsubmit=async event=>{
    event.preventDefault();
    if(busy||dirty()||!previous)return;
    root.inert=true;busy=true;pause();
    el('delivery').textContent='Making a private revision…';
    try{
      const result=await request(path+'/'+previous+'/build',{label:el('label').value});
      el('film').href=root.dataset.project+'/revisions/'+result.id+'/cinematics';
      el('canvas').href=root.dataset.project+'/canvas?revision='+result.id;
      el('desktop').href=root.dataset.project+'/revisions/'+result.id+'/play#desktop-game';
      el('web').href=root.dataset.project+'/revisions/'+result.id+'/play#web-game';
      el('revision').href=root.dataset.project+'#revision-'+result.id;
      el('build').remove();el('review').hidden=false;
      el('delivery').textContent='Ready for your review.';
    }catch(e){el('delivery').textContent=e.message;}
    finally{busy=false;root.inert=false;if(!el('review').hidden)el('canvas').focus();}
  };
  el('versions').onclick=()=>{document.getElementById('level-versions').open=true;};
  const more=el('more');
  if(more)more.onclick=async()=>{
    more.disabled=true;
    try{
      const result=await request(path+'/history/'+more.dataset.lvMore);
      for(const item of result.rows){
        const a=document.createElement('a'),li=document.createElement('li');
        a.textContent=item.title+' · v'+item.version+' · '+(item.genre==='quest'?'RPG quest':item.genre==='voxel'?'Voxel island':item.genre==='life'?'Household':item.genre==='shooter'?'First person':item.genre==='stealth'?'Stealth':'Platformer');a.href=path+'/'+item.id;
        li.append(a);el('history').append(li);
      }
      if(result.before)more.dataset.lvMore=result.before;
      else more.hidden=true;
    }catch(e){fail(e.message);}
    finally{more.disabled=false;}
  };
  el('export').onclick=()=>{
    try{
      const url=URL.createObjectURL(new Blob([JSON.stringify(pack(data),null,2)],{type:'application/json'}));
      const link=document.createElement('a');link.href=url;link.download=quest?'GameBrain-quest.json':island?'GameBrain-island.json':life?'GameBrain-household.json':shooter?'GameBrain-beacons.json':stealth?'GameBrain-patrol.json':'GameBrain-level.json';link.click();
      setTimeout(()=>URL.revokeObjectURL(url),10000);
    }catch(e){fail(e.message);}
  };
  el('import').onclick=()=>el('file').click();
  el('file').onchange=async()=>{
    const file=el('file').files[0];
    if(!file||busy)return;
    el('file').value='';busy=true;root.inert=true;
    try{
      if(file.size>16384)throw new Error('size');
      const raw=JSON.parse(await file.text());
      const next=unpack(raw,data.title);
      if(quest)for(const key of Object.keys(data))if(!Object.hasOwn(next,key))delete data[key];
      Object.assign(data,next);
      imported();
      importedAdvice?.();
    }catch{fail('Choose a valid GameBrain '+(quest?'quest':island?'island':life?'household':shooter?'first-person':stealth?'patrol':'platformer')+' JSON up to 16 KiB. Your draft is unchanged.');}
    finally{busy=false;root.inert=false;}
  };
  window.addEventListener('beforeunload',event=>{
    if(!leaving&&dirty()){event.preventDefault();event.returnValue=true;}
  });
  window.addEventListener('pageshow',event=>{if(event.persisted&&busy)location.reload();});
}
