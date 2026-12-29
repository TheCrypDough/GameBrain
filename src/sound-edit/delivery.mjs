import {get,root} from './view.mjs';

export function movieDelivery(transport,state){
  const print=get('print');
  if(!print)return {update(){},busy:()=>false};
  const guide=get('picture'),movie=get('video'),screen=get('screen'),progress=get('progress');
  const plan=get('plan'),title=get('title');
  let rendering=false;
  function options(){
    const {scene,pinned,pinning}=state();
    if(!movie.value||movie.value==='local')return {prompt:'Choose a pinned movie under Muted picture. Local videos stay on this device.'};
    if(guide.hidden||guide.readyState<1||!Number.isFinite(guide.duration))return {prompt:'Waiting for the selected picture.'};
    if(pinning||pinned?.edit!==scene||pinned.title!==title.value.trim())
      return {prompt:'Pin the current mix and title to use them in a new movie.'};
    const {frames,fps}=scene;
    const delta=frames/fps-guide.duration;
    const fit=Math.abs(delta)<.001?'The picture fits.':delta<0?'Cut the end of the movie.':'Hold the last picture.';
    const name=movie.selectedOptions[0].textContent;
    const summary=`${name} with “${pinned.title}” · ${frames} frames at ${fps} fps · ${(frames/fps).toFixed(3)} s`;
    return {summary,prompt:summary+'. '+fit+' Replace original sound in a new private MP4. Captions download separately.',
      body:new URLSearchParams({movie:movie.value.split('/').at(-2),mix:pinned.versionId,frames,fps})};
  }
  function update(){
    const {prompt,body}=options();
    plan.textContent=prompt;
    print.disabled=rendering||!body;
  }
  title.addEventListener('input',update);
  movie.addEventListener('change',update);
  for(const event of ['emptied','loadedmetadata','durationchange','error'])guide.addEventListener(event,update);
  screen.onplay=()=>transport.stop();
  get('play').addEventListener('click',()=>screen.pause());
  for(const id of ['record','first-record'])get(id).addEventListener('click',()=>screen.pause());
  print.onclick=async()=>{
    const {body,summary}=options();
    if(!body||rendering)return;
    rendering=true;update();
    progress.textContent='Printing '+summary+'…';
    try{
      const res=await fetch(root.dataset.path+'/print',{method:'POST',redirect:'error',headers:{accept:'application/json'},body});
      const file=await res.json().catch(()=>null);
      if(!res.ok||![file?.assetId,file?.versionId].every(v=>typeof v==='string'&&/^[0-9a-f-]{36}$/u.test(v)))
        throw new Error(file?.error||'Could not print. Check the project and try again.');
      const asset='/studio/library/assets/'+file.assetId,version=asset+'/versions/'+file.versionId;
      get('printed').textContent='Last print · '+summary;
      get('movie-pin').href=asset+'#version-'+file.versionId;
      get('download').href=version+'/download';
      screen.src=version+'/preview';
      get('print-result').hidden=false;
      progress.textContent='Pinned a private movie. Play it back here to check the timing.';
    }catch(error){progress.textContent=error.message;}
    finally{rendering=false;update();}
  };
  return {update,busy:()=>rendering};
}
