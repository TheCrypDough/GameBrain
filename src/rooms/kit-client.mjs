export function delivery($,path,save,state){
  const form=$('kit');
  if(!form)return ()=>{};
  const button=$('deliver'),status=$('kit-status'),photo=$('with-scan'),rights=$('rights'),credit=$('attribution');
  const partner=$('partner-credit');
  let exporting=false,prior,paired=false;
  function consent(){
    $('model-terms').hidden=!photo.checked;
    rights.required=credit.required=photo.checked;
    partner.required=photo.checked&&paired;
    if(!photo.checked)rights.checked=false;
  }
  const output=$('output');
  photo.onchange=consent;
  output.onchange=()=>{photo.checked=false;consent();status.textContent='';sync();};
  function sync(){
    const {plan,saved,saving,dirty,frames}=state();
    const target=JSON.stringify(plan.anchor);
    if(prior!==target){
      paired=!!plan.anchor?.pair;
      photo.checked=false;
      partner.value=credit.value='';
      prior=target;
      $('partner-line').hidden=!paired;
      $('include-label').textContent=paired?'Include the two aligned photo models':'Include the aligned photo model';
      $('credit-label').textContent=paired?'A · Credits and reuse terms':'Credits and reuse terms for this copy';
      $('rights-text').textContent=paired?'I have permission to export both models.':'I have permission to export this model.';
      consent();
    }
    $('with-photo').hidden=!plan.anchor;
    const page=output.value==='page',stage=output.value==='usd';
    $('for-kit').hidden=$('native').hidden=page||stage;
    $('for-stage').hidden=!stage;
    $('for-page').hidden=!page;
    $('scan-tool').textContent=page?'The display data and credits will be inside the page.':
      stage?'The PLY travels separately. Check placement before enabling a splat renderer.':'Godot uses the geometry. Blender needs 5.3 for the splats.';
    const label=name=>$(name).selectedOptions[0].textContent;
    $('kit-look').textContent=label('quality')+' · '+label('sun')+' · '+
      (frames.length?frames.length+' frames at 24 fps':'Start camera only')+(page?' · '+label('coast'):'');
    button.disabled=saving||exporting;
    const action=!saved||dirty?'Save & download ':'Download ';
    button.textContent=exporting?'Preparing…':action+(page?'playable page':stage?'USD stage':'engine kit');
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    if(exporting||state().saving)return;
    const {plan,saved,dirty}=state(),include=photo.checked;
    const page=output.value==='page',stage=output.value==='usd';
    const editor=page||stage?output.value:$('blend')?.checked?'blender':'kit';
    const fields={quality:$('quality').value,time:$('sun').value,editor,scan:include?'include':'omit'};
    if(page)Object.assign(fields,{coast:$('coast').value,label:$('visit-label').value.trim()});
    if(include){
      if(!plan.anchor||!rights.checked||!credit.value.trim()||paired&&!partner.value.trim()){
        status.textContent='Check the model permissions and include credits first.';return;
      }
      Object.assign(fields,{cleared:'yes',credit:credit.value.trim()});
      if(paired)fields.partnerCredit=partner.value.trim();
    }
    const controls=[output,$('visit-label'),...[...form.elements].filter(v=>v.matches('input,textarea'))];
    exporting=true;sync();for(const v of controls)v.disabled=true;
    status.classList.remove('rm-trouble');
    try{
      if((dirty||!saved)&&!await save())throw new Error('Check the save message and try again.');
      const now=state();
      if(plan!==now.plan||now.dirty||!now.saved)throw new Error('The plan changed. Check this version first.');
      const {id,revision,sha256}=now.saved;
      status.textContent=(page?'Building a playable page':editor==='blender'?'Building the scene and kit':'Packing objects, surfaces and cameras')+' for v'+revision+'…';
      const res=await fetch(path+'/kit',{method:'POST',body:new URLSearchParams({...fields,source:id,digest:sha256})});
      const type=res.headers.get('content-type')||'';
      if(type.includes('application/json'))throw new Error((await res.json()).error||'Check this saved plan.');
      if(!res.ok||!type.includes(page?'application/octet-stream':'application/zip'))throw new Error('Check your sign-in and try again.');
      const bytes=await res.blob();
      const url=URL.createObjectURL(bytes),a=document.createElement('a');
      a.href=url;a.download=page?'walkthrough-v'+revision+'.html':(stage?'stage-v':'layout-v')+revision+'.zip';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      status.textContent='v'+revision+' · '+(bytes.size/1048576).toFixed(1)+' MiB · '+
        (include?'Includes the photo model. ':'Geometry only. ')+
        (page?'Open the HTML in a browser.':stage?'Unzip and open Unreal/Check.html. See README.md to load the shot.':'Unzip and open project.godot to play.');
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
