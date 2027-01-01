import { cameraReturn,preview } from './plan.mjs';

function describe(a,b){
  const diff=[],n=v=>Number(v.toFixed(2));
  const d=Math.hypot(a.east-b.east,a.north-b.north,a.up-b.up);
  if(d>.001)diff.push('Moved '+Number(d.toFixed(3))+' m');
  const turn=((b.heading-a.heading+540)%360)-180;
  if(Math.abs(turn)>.01)diff.push((turn>0?'Right ':'Left ')+n(Math.abs(turn))+'°');
  if(Math.abs(b.pitch-a.pitch)>.01)diff.push('Tilt '+n(b.pitch-a.pitch)+'°');
  if(Math.abs(b.fov-a.fov)>.01)diff.push('View '+n(a.fov)+'° → '+n(b.fov)+'°');
  return diff.join(' · ')||'Same framing here';
}
function changed(a,b){
  const turn=Math.abs(a.heading-b.heading);
  return Math.hypot(a.east-b.east,a.north-b.north,a.up-b.up)>.001||
    Math.min(turn,360-turn)>.01||Math.abs(a.pitch-b.pitch)>.01||Math.abs(a.fov-b.fov)>.01;
}
function compatible(a,b){
  return JSON.stringify(a.scale)===JSON.stringify(b.scale)&&JSON.stringify(a.climbs)===JSON.stringify(b.climbs)&&
    a.stops.length===b.stops.length&&a.stops.every((m,i)=>m.seconds===b.stops[i].seconds);
}

// A and B use the same clock and renderer. Switching never changes the
// proposed path or the surrounding draft. Import touches only the undo stack.
export function cameraComparison({by,base,match,read,replace,switchView,seek}){
  const original=preview(base),file=by('camera-file'),label=by('camera-status');
  const prior=by('before-camera'),after=by('after-camera'),panel=by('from-editor');
  const controls=by('map').closest('.gs-control');
  let before=false,first=-1,serial=0,proposed;
  function select(old){
    before=old;
    prior.setAttribute('aria-pressed',String(old));after.setAttribute('aria-pressed',String(!old));
    controls.inert=old;
    by('submit').disabled=by('unpack-camera').disabled=old;
    if(file)file.disabled=old;
  }
  function update(plan,path,canUndo){
    serial++;
    label.textContent='';
    panel.hidden=by('camera-head').hidden=!plan.track;
    proposed=path;
    select(false);
    by('undo-camera').disabled=!canUndo;
    if(!plan.track)return;
    const incoming=plan.track.source===match;
    by('compare-camera').hidden=!incoming;
    first=incoming?path.images.findIndex((p,i)=>changed(original.images[i],p)):-1;
    by('first-change').disabled=first===-1;
    if(incoming)label.textContent=first===-1?'No framing change above 1 mm or 0.01°.':
      'First framing change at Studio frame '+first+'. Scrub to compare. Save for a separate review.';
  }
  if(file){
    if(location.hash==='#bring-camera')by('load-camera').open=true;
    file.onchange=async()=>{
      const chosen=file.files[0],ticket=++serial;
      if(!chosen)return;
      file.value='';
      const plan=read();
      try{
        if(!compatible(base,plan))throw Error('Restore the original timing, alignment and climbs before importing this camera.');
        if(!chosen.size||chosen.size>96*1024)throw Error('Choose a scan camera JSON up to 96 KiB.');
        const input=JSON.parse(await chosen.text());
        if(ticket!==serial||before)return;
        const next=cameraReturn(plan,input,match);
        replace(next);
        by('load-camera').open=false;
        by('view').scrollIntoView({block:'start'});
      }catch(e){
        if(ticket===serial)label.textContent=e instanceof SyntaxError?'Choose a readable scan camera JSON from Blender.':e.message;
      }
    };
  }
  by('undo-camera').onclick=()=>{
    if(before)select(false);
    by('undo').click();
  };
  by('unpack-camera').onclick=()=>replace({...read(),track:undefined});
  prior.onclick=()=>{select(true);switchView();};
  after.onclick=()=>{select(false);switchView();};
  by('first-change').onclick=()=>{if(first>=0)seek(first);};
  function frame(f){
    if(panel.hidden)return;
    by('frame-change').textContent=by('compare-camera').hidden?'':describe(original.images[f],proposed.images[f]);
    by('camera-frame').textContent=(before?'Original':'Blender')+' · Studio '+f+' → Blender '+(f+1);
  }
  return {update,frame,get before(){return before;},base,original};
}
