import {checkBrief} from './check-brief.mjs';

export function fieldCheckClient(root,path,request,issue){
  const form=root.querySelector('[data-fc-record],[data-fc-reply]');
  if(!form)return;
  const field=name=>form.querySelector('[data-fc-'+name+']');
  const button=field('save'),error=field('error');
  const {fcLineup:lineup,fcReply:observation,fcLimit}=form.dataset;
  const parts=[...form.querySelectorAll('[data-fc-include]')].map(box=>({key:box.dataset.fcInclude,text:box.dataset.fcText,box}));
  const shared=()=>parts.filter(part=>part.box.checked).map(part=>part.key);
  const details=()=>observation?{kind:'check-respond',observation,role:field('role').value,include:shared(),ask:field('ask').value}:
    {kind:'check-record',ref:form.querySelector('input[name=ref]:checked').value,previous:form.dataset.fcPrev||null,notes:{
      setup:field('setup').value,action:field('action').value,observed:field('observed').value,result:field('result').value}};
  const initial=JSON.stringify(details());
  let saving=false,done=false;
  function update(){
    if(done||saving)return;
    if(observation){
      const ask=field('ask').value;
      const message=checkBrief(parts,shared(),ask);
      const left=Number(fcLimit)-message.length;
      field('preview').textContent=message||'Nothing selected yet.';
      field('count').textContent=left<0?'Shorten by '+(-left)+' characters. Uncheck a detail and summarize it in the question.':
        left+' characters left. Include a question.';
      button.disabled=left<0||!ask.trim();
    }
  }
  update();
  form.addEventListener('input',update);
  form.addEventListener('change',update);
  window.addEventListener('beforeunload',event=>{
    if(!done&&initial!==JSON.stringify(details())){
      event.preventDefault();
      event.returnValue=true;
    }
  });
  window.addEventListener('pageshow',event=>{
    if(event.persisted&&done)location.reload();
    else update();
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(saving||done||button.disabled)return;
    const payload={...details(),lineup,request:root.dataset.wsId};
    error.textContent='';
    saving=true;
    const enabled=[...form.querySelectorAll('input:enabled,textarea:enabled,button:enabled,select:enabled')];
    for(const item of enabled)item.disabled=true;
    try{
      const receipt=await request(path+'/lineups',payload);
      const id=receipt?.id;
      if(typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id)||
        receipt.request!==payload.request||receipt.lineup!==lineup||receipt.observation!==observation||
        (!observation&&id!==payload.request)){
        throw new Error('Studio could not confirm this save. Your entries are still here. Retry without changing them.');
      }
      done=true;
      location.assign(observation?path+'/'+id:'?checks='+lineup+'&result='+id);
    }catch(err){
      saving=false;
      for(const item of enabled)item.disabled=false;
      issue(error,err);
      update();
    }
  });
}
