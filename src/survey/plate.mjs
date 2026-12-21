import { aligned,defaults } from '../splats/align.mjs';
import { viewer } from '../splats/renderer.mjs';
import { fit,placeSplats } from './frame.mjs';

export function plate($,path,refresh){
  const canvas=$('plate'),mode=$('backdrop'),label=$('capture-info');
  let tag='',job,photo,frame,link;
  const clean=()=>{
    job?.abort();job=null;
    canvas.hidden=true;
    photo?.dispose();photo=null;frame=null;
  };
  const fail=()=>{
    clean();mode.value='room';
    label.textContent='Photo view unavailable. Check the model pin and WebGL 2. You can still edit or detach the saved alignment.';
    refresh();
  };
  async function fetchRecord(anchor){
    const controller=new AbortController();
    job=controller;
    const options={redirect:'error',cache:'no-store',signal:controller.signal};
    try{
      const res=await fetch(link+'/basis.json',options);
      if(!res.ok)throw new Error();
      const source=await res.json(),local=fit(source,anchor);
      const file=await fetch(source.points,options);
      if(!file.ok||file.headers.get('content-type')!=='application/octet-stream')throw new Error();
      const raw=new Float32Array(await file.arrayBuffer());
      if(controller!==job)return;
      const data=placeSplats(aligned(raw,defaults),local);
      frame=local;photo=viewer(canvas);photo.use(data);
      job=null;refresh();
    }catch{if(controller===job)fail();}
  }
  function sync(anchor,saved){
    const key=JSON.stringify(anchor);
    $('registration').hidden=!anchor;
    $('layer').hidden=!anchor;
    $('measure').hidden=!anchor||!saved||JSON.stringify(saved.plan.anchor)!==key;
    if(key!==tag){
      clean();tag=key;
      mode.value=anchor?'photo':'room';
      label.textContent=anchor?'Match the perimeter to your reference views.':'';
      if(anchor)link=path.slice(0,-'/layout'.length)+'/reconstruct/'+anchor.capture;
    }
    if(anchor){
      $('original').href=link;
      if(saved)$('measure').href=link+'/floor?from='+saved.id;
    }
  }
  function draw(anchor,pose,w,h){
    const layer=mode.value;
    if(!anchor||layer==='room'){
      canvas.hidden=true;
      if(photo||job)label.textContent='Showing the geometry used for collisions.';
      return;
    }
    if(!photo){
      if(!job){
        label.textContent='Aligning the private model…';
        fetchRecord(anchor);
      }
      return;
    }
    try{
      canvas.classList.toggle('rm-blend',layer==='blend');
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      photo.draw({...pose,up:pose.height});
      canvas.hidden=false;
      const closest=Math.min(...frame.cameras.map(v=>Math.hypot(v.east-pose.east,v.north-pose.north,v.height-pose.height)));
      label.textContent=(frame.metric?'Supplied scale':'Preview scale')+' · '+closest.toFixed(1)+' m to nearest camera. Unseen surfaces can have gaps.';
    }catch{fail();}
  }
  mode.onchange=refresh;
  return {draw,sync,hide:()=>{canvas.hidden=true;},clean};
}
