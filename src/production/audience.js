const form=document.querySelector('[data-au-editor]');
if(form){
  const keys=['audience','positioning','goal'];
  const read=()=>Object.fromEntries(keys.map(k=>[k,form.elements[k].value]));
  const history=[];
  const undo=form.querySelector('[data-au-undo]');
  const status=form.querySelector('[data-au-status]');
  const submit=form.querySelector('[type=submit]');
  const switcher=document.querySelector('[data-au-transfer]');
  const paused=document.querySelector('[data-au-paused]');
  let leaving=false;
  const changed=()=>keys.some(k=>form.elements[k].value!==form.elements[k].defaultValue);
  function refresh(){
    const edited=changed();
    if(switcher){
      switcher.querySelector('button').disabled=edited;
      paused.hidden=!edited;
    }
    undo.disabled=!history.length;
  }
  function fill(data,message){
    for(const key of keys)form.elements[key].value=data[key]??'';
    status.textContent=message;
    refresh();
  }
  for(const button of form.querySelectorAll('[data-au-angle]'))button.addEventListener('click',()=>{
    const angle=JSON.parse(button.dataset.auAngle);
    history.push(read());
    if(history.length>20)history.shift();
    fill(angle,angle.name?'Trying “'+angle.name+'”. Edit any line or undo.':'Starting over. Undo brings back the previous text.');
  });
  undo.onclick=()=>{if(history.length)fill(history.pop(),'Previous draft restored.')};
  form.querySelector('[data-au-tools]').hidden=false;
  form.addEventListener('input',()=>{status.textContent='';refresh()});
  window.addEventListener('beforeunload',event=>{
    if(changed()&&!leaving){event.preventDefault();event.returnValue=true;}
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(keys.some(k=>!form.elements[k].value.trim())){
      status.textContent='Give each question an answer before saving.';
      return;
    }
    if(form.inert)return;
    const body=new URLSearchParams(new FormData(form));
    form.inert=true;
    status.textContent='Saving…';
    try{
      const res=await fetch(form.action,{method:'POST',headers:{accept:'application/json'},body,redirect:'error'});
      if(res.ok){
        const {url}=await res.json();
        leaving=true;
        location.assign(url);
        return;
      }
      status.textContent=res.status===409?'The plan or draft changed. Open this piece in another tab to compare. Your words are still here.':
        'Review your answers. If your session expired, sign in again in another tab.';
    }catch{status.textContent='Could not confirm the save. Check your connection and try again.'}
    form.inert=false;
    submit.focus();
  });
  window.addEventListener('pageshow',()=>{leaving=false;form.inert=false;refresh()});
  refresh();
}
