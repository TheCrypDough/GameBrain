import {snapshot} from './volume.mjs';

const $=id=>document.getElementById(id);

async function send(path,fields,signal){
  let response;
  try{
    response=await fetch(path,{method:'POST',body:new URLSearchParams(fields),signal,redirect:'error'});
  }catch{throw new Error('Connection interrupted. Check saved versions before trying again.');}
  let result;
  try{result=await response.json();}
  catch{throw new Error('Check that your Studio session is still open.');}
  if(!response.ok)throw new Error(result.error??'Check your Studio session and try again.');
  return result;
}

export function projectPanel({state,world,camera,test,lock,unlock,busy}){
  const host=$('host')&&JSON.parse($('host').textContent);
  if(!host||!document.querySelector('meta[name="studio"]'))return ()=>{};
  const {layout,version,digest,canPrint}=host;
  const path=location.pathname,[base,part]=path.split('/blocks/');
  const [source,id]=part.split('/');
  const root=base.split('/places/')[0];
  const ui=$('private-controls').content;
  document.querySelector('aside nav').append(ui.querySelector('#private-tab'));
  $('page').before(ui.querySelector('#private-save'));
  $('page').classList.remove('major');
  $('test').after(ui.querySelector('#project'));
  $('private-save').onclick=()=>{
    $('save-dialog').close();
    $('private-tab').click();
    $('private-tab').scrollIntoView({block:'nearest'});
    $('private-tab').focus({preventScroll:true});
  };
  $('project-title').textContent='Layout '+layout+(version?' · Take '+version:' · New take');
  $('project-intro').textContent='Keep the blocks, light and starting view from Orbit. The original layout stays intact.';
  const music=$('music'),status=$('private-status'),permit=$('permit');
  let dirty=false,clip=host.movie,active;
  music.checked=$('score').checked=state.score??false;
  function refresh(edit=false){
    dirty||=edit;
    const current=camera();
    const evidence=test.evidence();
    const same=version&&!dirty&&$('light').value===state.light&&state.score===music.checked&&
      Object.keys(current).every(k=>current[k]===state.camera[k])&&state.test===evidence;
    $('saved').hidden=!version;
    $('ready').hidden=!same;
    $('changed').hidden=!!same;
    if(!same&&!$('screen').paused)$('screen').pause();
    $('private-save').textContent=same?'View saved take':'Keep in this project';
    $('store').hidden=!!same;
    $('store').textContent=version?'Save as a new take':'Save to project';
    $('store').disabled=busy();
    $('render').disabled=busy()||!permit.checked||!same;
    if(!same)permit.checked=false;
    if(evidence){
      const values=evidence.trials.map(t=>t.samples[1].report.p95.toFixed(1));
      $('evidence').textContent='Browser test · '+evidence.target+' fps target. Moving cuts P95 '+values[0]+
        ' ms full, '+values[1]+' ms nearby. All six sets of intervals stay in the project.';
    }else $('evidence').textContent='No timing attached. Test speed compares two ways to rebuild the same edit.';
    if(!same&&!busy())status.textContent='';
  }
  $('score').onchange=()=>{music.checked=$('score').checked;refresh();};
  music.onchange=()=>{$('score').checked=music.checked;refresh();};
  permit.onchange=()=>refresh();
  $('store').onclick=async()=>{
    if(busy())return;
    lock();
    status.textContent='Saving the set…';
    try{
      const record={blocks:snapshot(world),camera:camera(),test:test.evidence(),score:music.checked,light:$('light').value};
      const dest=base+'/blocks/'+source;
      const saved=await send(dest+'/save',{record:JSON.stringify(record)});
      if(id===saved.id){
        dirty=false;unlock();
        status.textContent='This version is already saved.';
        if(!$('ready').hidden)return;
        location.reload();
      }else location.assign(dest+'/'+saved.id+'#project');
    }catch(error){
      unlock();
      status.textContent=error.message+' Your edits are still here.';
    }
  };
  function screening(){
    $('screening').hidden=!clip;
    $('print').hidden=!!clip||!canPrint;
    $('setup').hidden=!!clip||canPrint;
    if(clip){
      $('screen').src=clip+'/preview';
      $('download').href=clip+'/download';
    }
  }
  if(version){
    $('ask').href=root+'/canvas?studioWork=blocks.'+id;
    screening();
  }

  $('interrupt').onclick=()=>active?.abort();
  $('render').onclick=async()=>{
    if(!version||busy()||!permit.checked||clip||$('ready').hidden)return;
    const job=new AbortController();
    active=job;
    lock();$('interrupt').disabled=false;
    $('printing').hidden=false;$('rendered').value=0;
    status.textContent='Opening the camera…';
    let timer;
    async function progress(){
      try{
        const res=await fetch(path+'/progress',{signal:job.signal,redirect:'error'});
        const data=res.ok&&await res.json();
        if(job===active&&data){
          $('rendered').value=data.done;
          status.textContent=data.done===data.total?'Checking the movie…':data.done+' of '+data.total+' frames';
        }
      }catch{/* The render request gives the final result. */}
      if(job===active)timer=setTimeout(progress,800);
    }
    timer=setTimeout(progress,450);
    try{
      const result=await send(path+'/render',{digest,confirm:'yes'},job.signal);
      clip=result.movie;screening();
      status.textContent='Saved in the private Library.';
    }catch(error){
      status.textContent=job.signal.aborted?'Stopped. Reopen the take to check whether it finished.':error.message;
    }finally{
      clearTimeout(timer);
      active=null;job.abort();permit.checked=false;
      $('printing').hidden=true;unlock();
    }
  };
  refresh();
  return refresh;
}
