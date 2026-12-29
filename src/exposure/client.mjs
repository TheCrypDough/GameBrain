import {requestId} from '../studio-request.mjs';
import {studyReview} from '../workspace/study-client.mjs';
import {offerSettings} from '../workspace/guide-settings.mjs';
import {editMotion} from './editor.mjs';

function projectWriter(root){
  const get=name=>root.querySelector(`[data-rl="${name}"]`);
  const keep=get('keep'),takePath=get('open')?.getAttribute('href');
  let lastTake;
  function sync(values){
    const saved=lastTake?.done&&lastTake.settings===JSON.stringify(values);
    keep.disabled=!!saved;
    get('kept').hidden=!saved;
    if(saved)get('open').href=takePath+'/'+lastTake.id;
  }
  async function save(file,values,title){
    const settings=JSON.stringify(values);
    if(lastTake?.settings!==settings)lastTake={id:requestId(),settings};
    const {id}=lastTake;
    const meta={id,parent:null,name:title,workflow:null,mission:null};
    get('progress').textContent='Saving the pictures and timing to this project…';
    const response=await fetch(takePath+'/save',{method:'POST',redirect:'error',headers:{
      accept:'application/json','content-type':'application/octet-stream',
      'x-gamebrain-take':encodeURIComponent(JSON.stringify(meta))
    },body:file,signal:AbortSignal.timeout(60000)});
    const data=await response.json().catch(()=>null);
    if(!response.ok||data?.id!==id)throw new Error(typeof data?.error==='string'?data.error:'Could not confirm the save. Check the project before trying again.');
    lastTake.done=true;
    sync(values);
    get('progress').textContent='';
  }
  return {save,sync};
}
const root=document.querySelector('[data-exposure]');
if(root)editMotion(root,{review:studyReview,keepTake:projectWriter(root),guide:offerSettings});
