import { aligned,defaults } from '../splats/align.mjs';
import { lighting,receive } from '../splats/radiance.mjs';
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
  const fail=(message)=>{
    clean();mode.value='room';
    label.textContent=message||'Photo view unavailable. Check the model pin and WebGL 2. You can still edit or detach the saved alignment.';
    refresh();
  };
  async function fetchRecord(anchor){
    const controller=new AbortController();
    job=controller;
    const options={redirect:'error',cache:'no-store',signal:controller.signal};
    try{
      if(anchor.pair){
        const res=await fetch(path+'/pair',{...options,method:'POST',body:new URLSearchParams({anchor:JSON.stringify(anchor)})});
        if(!res.ok){
          const data=await res.json();
          if(controller===job)fail(data.error);
          return;
        }
        const file=await receive(res);
        if(controller!==job)return;
        const first=Number(res.headers.get('X-First-Count'));
        const local={origin:[0,0,0],rows:[[1,0,0],[0,1,0],[0,0,1]],scale:1};
        const data=placeSplats(aligned(file.points,defaults),local);
        frame={pair:'A · '+first.toLocaleString()+' points / B · '+(file.count-first).toLocaleString()+' points'};
        photo=viewer(canvas,file.degree?3:2);photo.use(data,lighting(file,defaults,local.rows));
        job=null;refresh();return;
      }
      const res=await fetch(link+'/basis.json',options);
      if(!res.ok)throw new Error();
      const source=await res.json(),local=fit(source,anchor);
      const file=await receive(await fetch(source.points+'&color=sh',options));
      if(controller!==job)return;
      const data=placeSplats(aligned(file.points,defaults),local);
      frame=local;photo=viewer(canvas,file.degree?3:2);photo.use(data,lighting(file,defaults,local.rows));
      job=null;refresh();
    }catch{if(controller===job)fail();}
  }
  function sync(anchor,saved){
    const key=JSON.stringify(anchor);
    $('registration').hidden=!anchor;
    $('layer').hidden=!anchor;
    $('unpair').hidden=!anchor?.pair;
    $('original').textContent=anchor?.pair?'A · Source views':'Source views';
    $('measure').hidden=!anchor||!!anchor.pair||!saved||JSON.stringify(saved.plan.anchor)!==key;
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
        label.textContent=anchor.pair?'Aligning both models at the door…':'Aligning the private model…';
        fetchRecord(anchor);
      }
      return;
    }
    try{
      canvas.classList.toggle('rm-blend',layer==='blend');
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      const visible=photo.draw({...pose,up:pose.height});
      canvas.hidden=false;
      if(!visible){
        label.textContent='Outside the photo view. Turn toward the model or switch to Geometry.';
        return false;
      }
      if(frame.pair){
        label.textContent=frame.pair+'. Inspect seams, gaps and reflections. Only geometry blocks movement.';
        return;
      }
      const closest=Math.min(...frame.cameras.map(v=>Math.hypot(v.east-pose.east,v.north-pose.north,v.height-pose.height)));
      label.textContent=(frame.metric?'Supplied scale':'Preview scale')+' · '+closest.toFixed(1)+' m to nearest camera. Unseen surfaces can have gaps.';
    }catch{fail();}
  }
  mode.onchange=refresh;
  const face=pose=>photo?.face({...pose,up:pose.height});
  return {draw,face,sync,hide:()=>{canvas.hidden=true;},clean};
}
