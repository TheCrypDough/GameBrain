import { propReturn } from './prop-client.mjs';
import { printMovie } from './film-client.mjs';

export function delivery($,path,save,state,showMovie,restore,propose){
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
  const output=$('output'),permit=$('approve-film');
  const clear=()=>{if(permit)permit.checked=false;};
  const start=$('print-film');
  start.hidden=false;
  start.onclick=()=>{
    form.closest('details').open=true;
    if(output.value!=='film'){output.value='film';output.onchange();}
    output.focus();output.scrollIntoView({block:'center'});
  };
  photo.onchange=()=>{clear();consent();sync();};
  output.onchange=()=>{clear();photo.checked=false;consent();status.textContent='';sync();};
  $('film-sound').onchange=()=>{clear();sync();};
  const scene=k=>$(k).selectedOptions[0].textContent;
  let priorPlan,look;

  const back=propReturn($,state,propose);
  const discussion=$('set-ask'),hint=$('set-note');
  const planned='Use counts and timing only. Review the draft on Canvas before asking the team.';
  let recall=null;
  discussion.onclick=async()=>{
    const {plan,saving,saved,dirty}=state();
    if(exporting||saving)return;
    if((dirty||!saved)&&!await save()){
      hint.textContent='Check the save message first.';return;
    }
    const latest=state();
    if(plan!==latest.plan||latest.dirty||!latest.saved||output.value!=='linked'||exporting){
      hint.textContent='Review the layout and try again.';return;
    }
    location.assign(path.slice(0,path.lastIndexOf('/places/'))+'/canvas?studioWork=departments.'+latest.saved.id);
  };
  sync.reopen=async()=>{
    const hash=location.hash,id=/^#linked-([a-f0-9-]{36})$/u.exec(hash)?.[1];
    if(!id)return;
    const {plan,saved}=state();
    form.closest('details').open=true;
    output.value='linked';output.onchange();
    output.scrollIntoView({block:'center'});
    if(saved?.id===id)return;
    try{
      const r=await fetch(path+'/'+id,{redirect:'error',cache:'no-store'});
      if(!r.ok)throw new Error();
      const version=await r.json();
      const now=state();
      if(output.value!=='linked'||location.hash!==hash)return;
      if(now.plan!==plan||now.dirty||now.saving||exporting||saved!==now.saved||version.id!==id||
          !restore(version.plan))throw new Error();
      recall={plan:state().plan,revision:version.revision};
      sync();
    }catch{
      hint.textContent='Could not load the earlier set. Check your plan and open the source version again.';
    }
  };

  function sync(){
    const {plan,saved,saving,dirty,frames}=state();
    const film=output.value==='film',current=['quality','sun','coast'].map(k=>$(k).value).join('/');
    if(plan!==priorPlan||look!==current){clear();priorPlan=plan;look=current;}
    start.disabled=exporting;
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
    const linked=output.value==='linked';
    $('for-kit').hidden=$('native').hidden=page||stage||film||linked;
    $('for-linked').hidden=!linked;
    back(linked,exporting);
    discussion.disabled=exporting||saving;
    discussion.textContent=dirty||!saved?'Save & draft a crew question':'Draft a crew question';
    hint.textContent=dirty&&recall?.plan===plan?'v'+recall.revision+' reopened as a draft. Save to make a new version or Undo to return.':planned;
    $('for-film').hidden=!film;
    $('foot-guide').hidden=$('film-sound').value!=='steps';
    $('shot-note').textContent=frames.length?'Credits stay with the saved version. Save them separately to share with the MP4.':
      'In Walk, add a camera mark at both ends of the move.';
    if(permit)permit.required=film;
    $('for-stage').hidden=!stage;
    $('for-page').hidden=!page;
    $('scan-tool').textContent=film?'The MP4 will show this appearance. The original photos and model stay in Studio.':page?'The display data and credits will be inside the page.':
      stage?'The PLY travels separately. Check placement before enabling a splat renderer.':'Godot uses the geometry. Blender needs 5.3 for the splats.';
    const usingPhoto=(page||film)&&photo.checked;
    $('kit-look').textContent=(usingPhoto?(paired?'Two photo models':'Photo model'):scene('quality')+' · '+scene('sun'))+' · '+
      (frames.length?frames.length+' frames at 24 fps':'Start camera only')+((page||film)&&!usingPhoto?' · '+scene('coast'):'');
    if(plan.daylight)$('kit-look').textContent+=' · '+(usingPhoto?'Photo lighting stays baked in':$('sun').value==='measured'?'Sky values included':'Sky kept with plan, selected light used');
    button.disabled=saving||exporting||linked&&!$('blend')||film&&(!permit||!frames.length);
    const action=!saved||dirty?'Save & download ':'Download ';
    button.textContent=exporting?'Preparing…':film?(!saved||dirty?'Save & render MP4':'Render MP4'):
      action+(page?'playable page':stage?'USD stage':linked?'linked set':'engine kit');
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    if(exporting||state().saving)return;
    const {plan,saved,dirty}=state(),include=photo.checked;
    const page=output.value==='page',stage=output.value==='usd';
    const film=output.value==='film';
    const linked=output.value==='linked';
    if(linked&&!$('blend'))return;
    const editor=page||stage||film||linked?output.value:$('blend')?.checked?'blender':'kit';
    const fields={quality:$('quality').value,time:$('sun').value,editor,scan:include?'include':'omit'};
    if(film){
      if(!permit?.checked)return;
      Object.assign(fields,{sound:$('film-sound').value,coast:$('coast').value,confirm:'yes'});
    }
    if(page)Object.assign(fields,{coast:$('coast').value,label:$('visit-label').value.trim()});
    if(include){
      if(!plan.anchor||!rights.checked||!credit.value.trim()||paired&&!partner.value.trim()){
        status.textContent='Check the model permissions and include credits first.';return;
      }
      Object.assign(fields,{cleared:'yes',credit:credit.value.trim()});
      if(paired)fields.partnerCredit=partner.value.trim();
    }
    const controls=[output,$('visit-label'),...[...form.elements].filter(v=>v.matches('input,textarea,select'))];
    exporting=true;sync();for(const v of controls)v.disabled=true;
    status.classList.remove('rm-trouble');
    try{
      if((dirty||!saved)&&!await save())throw new Error('Check the save message and try again.');
      const now=state();
      if(plan!==now.plan||now.dirty||!now.saved)throw new Error('The plan changed. Check this version first.');
      const {id,revision,sha256}=now.saved;
      if(film){
        status.textContent='Rendering layout v'+revision+' on the Studio host…';
        await printMovie($,path,{...fields,source:id,digest:sha256},showMovie);
        status.textContent='Layout v'+revision+' · Verified MP4 in your Library.';
        return;
      }
      status.textContent=(page?'Building a playable page':linked?'Linking three departments':editor==='blender'?'Building the scene and kit':'Packing objects, surfaces and cameras')+' for v'+revision+'…';
      const res=await fetch(path+'/kit',{method:'POST',body:new URLSearchParams({...fields,source:id,digest:sha256})});
      const type=res.headers.get('content-type')||'';
      if(type.includes('application/json'))throw new Error((await res.json()).error||'Check this saved plan.');
      if(!res.ok||!type.includes(page?'application/octet-stream':'application/zip'))throw new Error('Check your sign-in and try again.');
      const bytes=await res.blob();
      const url=URL.createObjectURL(bytes),a=document.createElement('a');
      a.href=url;a.download=page?'walkthrough-v'+revision+'.html':(stage?'stage-v':linked?'linked-v':'layout-v')+revision+'.zip';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      status.textContent='v'+revision+' · '+(bytes.size/1048576).toFixed(1)+' MiB · '+
        (include?'Includes the photo model. ':'Geometry only. ')+
        (page?'Open the HTML in a browser.':linked?'Unzip and open native/Inspect.html or native/Stage.blend.':stage?'Unzip and open Unreal/Check.html. See README.md to load the shot.':'Unzip and open project.godot to play.');
    }catch(error){
      status.classList.add('rm-trouble');
      status.textContent=error instanceof TypeError?'The download stopped. Check your connection and try again.':error.message;
    }finally{
      exporting=false;
      for(const v of controls)v.disabled=false;
      rights.checked=false;
      clear();sync();
    }
  };
  return sync;
}
