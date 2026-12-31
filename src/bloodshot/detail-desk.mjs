import {inviteWriters} from './detail-team.mjs';
import {followEditor} from './detail-editor.mjs';

async function resume(desk){
  const status=desk.querySelector('[data-detail-load]');
  const link=desk.dataset.link;
  try{
    const response=await fetch(link+'/edit',{headers:{Accept:'application/json'},redirect:'error'});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'Could not open the exact saved clip.');
    const editor=followEditor(desk);
    editor.resume(data,link);
    inviteWriters(desk,editor);
    status.hidden=true;
  }catch(error){status.textContent=error.message;}
}

resume(document.querySelector('[data-detail-desk]'));
