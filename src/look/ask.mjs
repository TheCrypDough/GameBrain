import {briefCrew} from '../workspace/setting-client.mjs';

export function askArtists(root,get,art,attempt){
  const form=get('lk-brief'),note=get('lk-request'),open=get('lk-open');
  briefCrew(form);
  const content=()=>new URLSearchParams(new FormData(form));
  let prepared=content().toString();
  const pending=()=>content().toString()!==prepared;
  function explain(why){note.textContent=why;}
  function check(response){
    if(response.redirected||response.status===401)throw new Error('Sign in again to use the art team.');
    if(!response.ok)throw new Error('Check the brief, selected settings and project connection.');
  }
  form.addEventListener('submit',event=>{
    if(event.defaultPrevented)return;
    event.preventDefault();
    attempt(async()=>{
      explain('Preparing your team…');
      try{
        const body=content();
        const response=await fetch(form.action,{method:'POST',headers:{accept:'application/json'},body});
        check(response);
        const id=(await response.json().catch(()=>null))?.id;
        if(typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id)){
          throw new Error('Could not confirm the brief. Retry to check the same request.');
        }
        open.href=root.dataset.project+'/workspace/'+id;
        get('lk-review').hidden=false;
        prepared=body.toString();
        get('lk-ask').open=false;
        requestAnimationFrame(()=>open.focus({preventScroll:true}));
        explain('Brief saved. Open the workflow to review and send it, then check here for replies.');
      }catch(error){explain(error.message);}
    });
  });
  get('lk-return').onclick=()=>attempt(async()=>{
    const id=new URL(open.href).pathname.split('/').pop();
    const url=new URL(location.href);
    url.searchParams.set('from',id);
    explain('Checking replies…');
    try{
      const response=await fetch(url);
      check(response);
      const doc=new DOMParser().parseFromString(await response.text(),'text/html');
      const next=doc.querySelector('[data-look-studio] [data-art]');
      if(!next)throw new Error('Reopen this project in Look Studio.');
      if(!art.bring(next,id)){
        explain('No settings yet. Check progress in the workflow, then try again.');
        return;
      }
      history.replaceState(null,'',url);
      explain('Team replies loaded. Your look is unchanged. Compare the settings below.');
    }catch(error){explain(error.message);}
  });
  return {pending};
}
