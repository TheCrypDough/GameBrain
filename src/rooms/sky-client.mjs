import {skyProfile,skyReading} from './daylight.mjs';

// Two original synthetic 1024 × 512 RGBE domes measured in Bloodshot 0.1.1.
// These are worked examples. They never stand in for a failed Library read.
const sample={
  low:{sun:{toward:[-.56785023,.42477593,-.70506144],radius_deg:.42199767,beam:[10.775906,8.376412,5.584275]},
    fill:[1.2516994,1.6934757,2.5647569],exposure:.5870359},
  soft:{sun:null,fill:[1.7303303,2.000311,2.3316507],exposure:1.5972828}
};
const degrees=value=>Math.round(value)+'°';
const signed=value=>(value>0?'+':'')+value;
const hex=color=>'#'+color.toString(16).padStart(6,'0');

export function lightingDesk($,{skies,path,current,change,reset}){
  const pick=$('sky-source'),light=$('sun'),measure=$('sky-read'),turn=$('sky-turn'),stops=$('sky-stops');
  const status=$('sky-status'),cancel=$('sky-cancel');
  const measured=new Option('Measured sky','measured');
  light.add(measured);
  for(const {version,title,label} of skies??[])
    pick.add(new Option(title+(label?' · '+label:''),version));
  if(skies?.length)pick.value=skies[0].version;
  $('sky-host').hidden=!!skies?.length;
  $('sky-library').hidden=skies===null;
  $('sky-host').textContent=skies===null?'Use either sample, or enable Bloodshot and local FFmpeg to read a panorama on this Studio host.':
    'Pin a 2:1 Radiance .hdr panorama in the Library and reopen this plan to measure it.';
  let reading,prior,comparing,other;
  function controls(){
    measure.textContent=Object.hasOwn(sample,pick.value)?'Try sample':'Measure sky';
    measure.disabled=pick.disabled=!!reading;
    cancel.hidden=!reading;
  }
  function setNote(){
    $('sky-angle').textContent=signed(Number(turn.value))+'°';
    $('sky-ev').textContent=signed(Number(stops.value))+' stops';
  }
  function sync(){
    const {daylight:sky}=current();
    const id=JSON.stringify(sky);
    const changed=id!==prior;
    if(changed){
      prior=id;
      if(sky){
        if(light.value!=='measured')other=light.value;
        light.value='measured';
      }else if(light.value==='measured')light.value=other||'afternoon';
    }
    measured.disabled=measured.hidden=!sky;
    $('sky-controls').hidden=!sky;
    if(!sky)return;
    const profile=skyProfile(sky);
    comparing=light.value!=='measured';
    if(comparing)other=light.value;
    $('sky-compare').textContent=comparing?'Use measured sky':'Compare with '+([...light.options].find(option=>option.value===other)?.textContent??'Afternoon');
    $('sky-current').textContent=comparing?'Comparing with '+light.selectedOptions[0].textContent:'Using measured sky';
    turn.value=String(sky.turn);
    stops.value=String(sky.stops);
    setNote();
    const disk=!!sky.sun;
    const share=Math.round(100*profile.share);
    $('sky-amount').textContent=disk?'Sun '+share+'% · Sky '+(100-share)+'%':'Sky only · no direct sun';
    $('sky-position').textContent=disk?(profile.bearing===null?'Overhead':degrees(profile.bearing%360)+' from north · '+degrees(profile.elevation)+' high'):'Soft fill from above';
    $('sky-limit').hidden=!profile.capped;
    $('sky-turn-box').hidden=profile.bearing===null;
    $('sky-orbit').setAttribute('transform','rotate('+(profile.bearing??0)+' 48 48)');
    $('sky-orbit').setAttribute('opacity',disk?'1':'0');
    $('sky-key').setAttribute('fill',hex(profile.sky));
    $('sky-fill').setAttribute('fill',hex(profile.air));
    $('sky-dial').setAttribute('aria-label',$('sky-position').textContent);
  }
  function stage(sky,msg){
    if(change(p=>{p.daylight=sky;},msg)){
      light.value='measured';
      reset();
      status.textContent=msg;
    }
  }
  function edit(){
    const sky=current().daylight;
    if(!sky)return;
    stage({...sky,turn:Number(turn.value),stops:Number(stops.value)},'Check the change in the shot. Undo restores the previous light.');
  }
  for(const control of [turn,stops]){
    control.oninput=setNote;
    control.onchange=edit;
  }
  $('sky-compare').onclick=()=>{
    light.value=comparing?'measured':other||'afternoon';
    reset();
  };
  $('sky-remove').onclick=()=>{
    if(change(p=>{delete p.daylight;},'Removed the sky from this draft.'))status.textContent='Undo to restore the sky.';
  };
  $('sky-zero').onclick=()=>{turn.value='0';stops.value='0';edit();};
  pick.onchange=controls;
  measure.onclick=async()=>{
    if(reading)return;
    const id=pick.value;
    if(Object.hasOwn(sample,id)){
      stage(skyReading({...sample[id],turn:0,stops:0}),'Sample sky in the draft. Check the shadows before saving.');
      return;
    }
    const before=current();
    const request=reading=new AbortController();
    controls();
    status.textContent='Measuring the pinned panorama on the Studio host…';
    try{
      const result=await fetch(path+'/sky',{method:'POST',body:new URLSearchParams({version:id}),
        redirect:'error',cache:'no-store',signal:request.signal});
      const data=await result.json();
      if(request.signal.aborted)return;
      if(!result.ok)throw new Error(data.error||'Check that the panorama is still pinned.');
      if(current()!==before)throw new Error('The draft changed during measurement. Measure the sky again on this version.');
      stage(skyReading(data.daylight),'Measured light in this draft. Save the plan to keep it.');
    }catch(error){
      if(!request.signal.aborted)status.textContent=error instanceof SyntaxError||error instanceof TypeError?
        'Open the room again after checking the Studio connection.':error.message;
    }finally{
      if(reading===request){reading=null;controls();}
    }
  };
  cancel.onclick=()=>{
    reading?.abort();
    reading=null;
    controls();
    status.textContent='Stopped. Your previous setup is intact.';
    measure.focus();
  };
  window.addEventListener('pagehide',()=>reading?.abort());
  controls();
  return sync;
}
