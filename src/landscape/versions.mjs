import {newRequest} from './brief.mjs';

export function projectVersions(root,ref,snapshot,hold){
  const find=name=>root.querySelector('[data-ls-'+name+']');
  const path=root.dataset.project+'/landscape';
  const title=find('title'),status=find('feedback');
  let working=false,retry;
  function say(text){
    status.hidden=false;
    status.textContent=text;
  }
  async function call(url,body){
    const response=await fetch(url,{headers:{accept:'application/json'},redirect:'error',
      ...(body&&{method:'POST',body:new URLSearchParams({data:JSON.stringify(body)})})});
    const result=await response.json();
    if(!response.ok)throw new Error(result.error||'Reopen your project.');
    return result;
  }
  async function save(copy){
    if(working)return;
    if(!title.reportValidity())return;
    working=true;
    hold();
    const source=ref.id??null;
    const production=root.querySelector('[data-keep-piece]:checked')?.value;
    const payload={title:title.value,...(production&&{production}),previous:copy?null:source,copied:copy?source:null,
      workflow:ref.workflow??null,...snapshot()};
    const key=JSON.stringify(payload);
    if(retry?.key!==key)retry={key,id:newRequest()};
    root.inert=true;
    root.setAttribute('aria-busy','true');
    say('Saving a private landscape…');
    try{
      const version=await call(path+'/save',{...payload,id:retry.id});
      if(version?.id!==retry.id||!Number.isSafeInteger(version.version)||version.version<1)
        throw new Error('Could not confirm this save. Retry to keep the same version.');
      window.location.assign(path+'/'+version.id);
    }catch(error){
      root.inert=false;
      root.removeAttribute('aria-busy');
      working=false;
      say(error instanceof TypeError?'Could not reach the Studio. Retry to keep this version.':error.message);
    }
  }
  const form=find('release');
  if(form)form.onsubmit=async event=>{
    event.preventDefault();
    if(working||!ref.id)return;
    const status=find('build-status');
    hold();
    if(JSON.stringify(snapshot().data)!==JSON.stringify(ref.data)){
      status.textContent='The scene changed. Save a version before building or reopen this one.';
      return;
    }
    working=true;
    root.inert=true;
    root.setAttribute('aria-busy','true');
    status.textContent='Building a private revision…';
    try{
      const start=form.elements.namedItem('start').value;
      if(!['play','opening','race','race-opening'].includes(start))throw new Error('Choose how play begins.');
      const opening=start.endsWith('opening'),race=start.startsWith('race');
      const {id}=await call(path+'/'+ref.id+'/build'+(start==='play'?'':'-'+start),{label:form.elements.namedItem('label').value});
      if(typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id))
        throw new Error('Could not confirm the revision. Reopen this version to check.');
      const base=root.dataset.project;
      find('film').href=base+'/revisions/'+id+'/cinematics';
      find('canvas').href=base+'/canvas?revision='+id;
      find('revision').href=base+'#revision-'+id;
      find('review').hidden=false;
      form.remove();
      status.textContent='Private revision ready. '+(race?'Time trial':'Walk')+' · '+(opening?'Starts with your saved camera opening.':'Starts in play.')+
        ' Choose a scene or play it on Canvas. Save a copy to try another start.';
    }catch(error){status.textContent=error.message;}
    finally{
      working=false;
      root.inert=false;
      root.removeAttribute('aria-busy');
      if(!find('review').hidden)find('film').focus();
    }
  };
  find('pin').onclick=()=>save(false);
  if(find('copy'))find('copy').onclick=()=>save(true);
  const older=find('older');
  if(older)older.onclick=async()=>{
    if(older.disabled)return;
    older.disabled=true;
    try{
      const page=await call(path+'/history/'+older.dataset.lsOlder);
      const list=find('list');
      const first=list.children.length;
      for(const row of page.rows){
        const li=document.createElement('li'),link=document.createElement('a');
        link.href=path+'/'+row.id;
        link.textContent=row.title+' · v'+row.version+' · '+row.created_at.slice(0,16).replace('T',' ')+' UTC';
        link.target='_blank';
        link.rel='noopener';
        li.append(link);
        if(ref.apply){
          const mix=document.createElement('a');
          mix.href=link.href+'?from='+ref.apply;
          mix.textContent='Try with this crew ↗';
          mix.target='_blank';
          mix.rel='noopener';
          li.append(mix);
        }
        if(find('player')){
          const choice=document.createElement('a');
          choice.target='_blank';choice.rel='noopener';choice.dataset.lsPlace=row.id;
          choice.textContent='Try with this player ↗';
          choice.hidden=!find('player').value;
          if(!choice.hidden)choice.href=link.href+'?actor='+find('player').value;
          li.append(choice);
        }
        list.append(li);
      }
      older.hidden=!page.before;
      older.dataset.lsOlder=page.before??'';
      list.children[first]?.querySelector('a').focus();
    }catch{say('Could not open earlier landscapes. Try again.');}
    finally{older.disabled=false;}
  };
  // A restored browser page may predate a save that finished in this tab.
  window.addEventListener('pageshow',event=>{
    if(!event.persisted)return;
    root.removeAttribute('aria-busy');
    root.inert=false;
    working=false;
    say('An earlier tab view. Save a copy if this version has moved on.');
  });
}
