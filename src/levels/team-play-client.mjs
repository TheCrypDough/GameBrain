import './offline.mjs';

const root=document.querySelector('[data-run-preview]');
const button=root.querySelector('[data-run-save]'),status=root.querySelector('[data-run-status]');
const path=root.dataset.root+'/levels';
let busy=false;
button.disabled=false;
status.textContent='Trying a change restarts the run. Save to keep four editable actions and the level.';
button.onclick=async()=>{
  if(busy)return;
  const pause=root.querySelector('[data-lv-pause]');
  if(pause?.textContent==='Pause')pause.click();
  busy=true;button.disabled=true;
  status.textContent='Saving this exact performance…';
  try{
    const response=await fetch(path+'?tryTeams='+encodeURIComponent(root.dataset.runPreview),{
      method:'POST',redirect:'error',headers:{accept:'application/json'},body:new URLSearchParams({stamp:root.dataset.stamp})
    });
    const saved=await response.json();
    if(!response.ok)throw new Error(saved.error||'Reopen this rehearsal and try again.');
    if(saved?.id!==root.dataset.level||saved?.player!==root.dataset.player)
      throw new Error('Could not confirm this save. Retry to open the same result.');
    location.assign(path+'/'+saved.id);
  }catch(error){
    status.textContent=error.message;busy=false;button.disabled=false;button.focus();
  }
};
window.addEventListener('pageshow',event=>{if(event.persisted&&busy)location.reload();});
