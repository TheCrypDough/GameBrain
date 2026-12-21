export function delivery($,path,save,state){
  const form=$('kit');
  if(!form)return ()=>{};
  const button=$('deliver'),status=$('kit-status'),photo=$('with-scan'),rights=$('rights'),credit=$('attribution');
  let exporting=false,prior;
  function consent(){
    $('model-terms').hidden=!photo.checked;
    rights.required=credit.required=photo.checked;
    if(!photo.checked)rights.checked=false;
  }
  photo.onchange=consent;
  function sync(){
    const {plan,saved,saving,dirty,frames}=state();
    if(prior!==plan.anchor?.digest){
      photo.checked=false;
      credit.value='';
      prior=plan.anchor?.digest;
      consent();
    }
    $('with-photo').hidden=!plan.anchor;
    const label=name=>$(name).selectedOptions[0].textContent;
    $('kit-look').textContent=label('quality')+' · '+label('sun')+' · '+
      (frames.length?frames.length+' frames at 24 fps':'Start camera only');
    button.disabled=saving||exporting;
    button.textContent=exporting?'Preparing…':!saved||dirty?'Save & download engine kit':'Download engine kit';
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    if(exporting||state().saving)return;
    const {plan,saved,dirty}=state(),include=photo.checked;
    const editor=$('blend')?.checked?'blender':'kit';
    const fields={quality:$('quality').value,time:$('sun').value,editor,scan:include?'include':'omit'};
    if(include){
      if(!plan.anchor||!rights.checked||!credit.value.trim()){
        status.textContent='Check the model permissions and include credits first.';return;
      }
      Object.assign(fields,{cleared:'yes',credit:credit.value.trim()});
    }
    const controls=[...form.elements].filter(v=>v.matches('input,textarea'));
    exporting=true;sync();for(const v of controls)v.disabled=true;
    status.classList.remove('rm-trouble');
    try{
      if((dirty||!saved)&&!await save())throw new Error('Check the save message and try again.');
      const now=state();
      if(plan!==now.plan||now.dirty||!now.saved)throw new Error('The plan changed. Check this version first.');
      const {id,revision,sha256}=now.saved;
      status.textContent=(editor==='blender'?'Building the scene and kit':'Packing objects, surfaces and cameras')+' for v'+revision+'…';
      const res=await fetch(path+'/kit',{method:'POST',body:new URLSearchParams({...fields,source:id,digest:sha256})});
      const type=res.headers.get('content-type')||'';
      if(type.includes('application/json'))throw new Error((await res.json()).error||'Check this saved plan.');
      if(!res.ok||!type.includes('application/zip'))throw new Error('Check your sign-in and try again.');
      const bytes=await res.blob();
      const url=URL.createObjectURL(bytes),a=document.createElement('a');
      a.href=url;a.download='layout-v'+revision+'.zip';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      status.textContent='v'+revision+' · '+(bytes.size/1048576).toFixed(1)+' MiB · '+
        (include?'Includes the photo model. ':'Geometry only. ')+'Unzip and open project.godot to play.';
    }catch(error){
      status.classList.add('rm-trouble');
      status.textContent=error instanceof TypeError?'The download stopped. Check your connection and try again.':error.message;
    }finally{
      exporting=false;
      for(const v of controls)v.disabled=false;
      rights.checked=false;
      sync();
    }
  };
  return sync;
}
