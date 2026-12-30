import {readCameraTrack} from './stage.mjs';

// Read only a bounded numeric exchange in the browser. No .blend, script,
// filename or imported metadata is uploaded or kept with a performance.
export function cameraTracks(value,source,plan){
  if(!value||value.format!=='gamebrain.cameras.v1'||value.fps!==24||
      Object.keys(value).length!==4||!Array.isArray(value.shots))throw Error('Choose the Cameras.json written by Blender.');
  if(!source||value.source!==source)throw Error('These cameras belong to another saved scene. Open the exact performance you sent to Blender.');
  if(value.shots.length!==plan.shots.length)throw Error('Restore the original camera cuts in Blender.');
  return plan.shots.map(({frames},i)=>{
    const track=readCameraTrack(value.shots[i],frames);
    if(plan.site&&track.some(row=>row[1]<.12))throw Error('Keep outdoor cameras at least 12 cm above the stage.');
    return track;
  });
}

function returned({pull,...shot},track){
  // A return has already captured any rack focus in its own focus keys.
  return {...shot,track};
}

export function cameraDesk({root,el,all,source,read,paint,change,fail,stop,focus}){
  const input=el('load-cameras'),panel=el('camera-audition');
  const chosen=new Set();
  let tracks,original,preview,showSaved=false;

  function label(index){
    const active=chosen.has(index)&&!showSaved;
    const count=chosen.size;
    el('visible-camera').textContent='Shot '+(index+1)+' · '+(active?'Blender preview':'Saved view');
    el('test-shot').textContent=(chosen.has(index)?'Keep saved view for shot ':'Try Blender for shot ')+(index+1);
    el('test-all').textContent=count===tracks.length?'Clear selection':'Try all shots';
    el('alternate').textContent=showSaved?'See selection':'Compare saved';
    el('alternate').setAttribute('aria-pressed',String(showSaved));
    el('alternate').disabled=!count;
    el('accept-cameras').disabled=!count;
    el('accept-cameras').textContent='Use '+count+(count===1?' camera':' cameras');
    for(const button of all('jump')){
      const shot=Number(button.dataset.fsJump);
      const included=chosen.has(shot);
      button.toggleAttribute('data-fs-picked',included);
      button.querySelector('span').textContent=included?'Blender':'Saved';
      button.setAttribute('aria-label','Shot '+(shot+1)+', '+(included?'Blender selected':'Saved view'));
    }
  }
  function audition(compare=false){
    showSaved=compare;
    preview=showSaved?original:{...original,shots:original.shots.map((shot,i)=>
      chosen.has(i)?returned(shot,tracks[i]):shot)};
    paint(true);
  }
  function close(apply){
    stop();
    const accepted=tracks;
    tracks=preview=original=null;
    panel.hidden=true;
    root.removeAttribute('data-fs-auditioning');
    focus();
    if(apply)change(n=>{
      for(const i of chosen)n.plan.shots[i]=returned(n.plan.shots[i],accepted[i]);
    });
    const next=apply?el('save'):input;
    (next.disabled?el('play'):next).focus();
  }
  function resetSelection(){
    chosen.clear();
    tracks.forEach((_,i)=>chosen.add(i));
  }
  if(input){
    input.onchange=async()=>{
      const file=input.files?.[0];input.value='';
      if(!file)return;
      stop();
      const saved=read();
      if(!saved.ready)return;
      el('error').textContent='';
      input.disabled=true;
      try{
        if(file.size>128*1024)throw Error('Choose a camera JSON under 128 KiB. Your .blend stays in Blender.');
        const data=cameraTracks(JSON.parse(await file.text()),source,saved.plan);
        const now=read();
        if(!now.ready||now.plan!==saved.plan)throw Error('Return to the saved scene before comparing cameras.');
        stop();
        original=saved.plan;tracks=data;resetSelection();
        panel.hidden=false;
        root.setAttribute('data-fs-auditioning','');
        audition();
        el('alternate').focus();
      }catch(error){
        fail(error instanceof SyntaxError?'Choose the Cameras.json written by Blender.':error.message);
      }finally{input.disabled=false;}
    };
    el('alternate').onclick=()=>audition(!showSaved);
    el('test-all').onclick=()=>{
      if(chosen.size===tracks.length)chosen.clear();else resetSelection();
      audition();
    };
    el('test-shot').onclick=()=>{
      const {index}=read();
      if(chosen.has(index))chosen.delete(index);else chosen.add(index);
      audition();
    };
    el('accept-cameras').onclick=()=>close(true);
    el('cancel-cameras').onclick=()=>close(false);
  }
  return {display:()=>preview,refresh:index=>{if(preview)label(index);}};
}
