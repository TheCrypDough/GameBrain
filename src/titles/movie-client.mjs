import {drawMotion,recipe,moves,fps} from './motion.mjs';

export function movieControls(panel,ctx,setup){
  const el=k=>panel.querySelector('[data-tm-'+k+']');
  const move=el('move'),time=el('time'),tick=el('scrub'),note=el('note'),play=el('play');
  const clips=setup.motion?.clips??[];
  const source=document.createElement('canvas');
  source.width=ctx.canvas.width;source.height=ctx.canvas.height;
  const still=source.getContext('2d',{willReadFrequently:true});
  const get=()=>recipe(move.value,Number(time.value));
  const selected=row=>row.move===move.value&&row.seconds===Number(time.value);
  const hash=()=>'#motion='+move.value+'-'+time.value;
  const film=setup.design.kind==='film';
  const form=panel.closest('form');
  const active=()=>!panel.hidden;
  let saved=false,working=false,ready=false,animation=0,displayed=false;

  function show(frame){
    const plan=get();
    tick.max=plan.frames-1;tick.value=frame;
    el('read').textContent=(frame+1)+' / '+plan.frames;
  }
  function paint(frame){
    if(!ready)return;
    if(!displayed)still.drawImage(ctx.canvas,0,0);
    displayed=true;
    show(frame);
    drawMotion(ctx,source,get(),frame);
  }
  function stop(){
    cancelAnimationFrame(animation);animation=0;
    play.textContent='Preview';
  }
  function reset(){
    stop();
    if(displayed)ctx.drawImage(source,0,0);
    displayed=false;
    show(Math.floor(get().frames/2));
  }
  el('still').onclick=reset;
  tick.oninput=()=>{stop();paint(Number(tick.value));};
  play.onclick=()=>{
    if(animation){stop();play.textContent='Resume';return;}
    const {frames}=get();
    const start=play.textContent==='Resume'&&Number(tick.value)<frames-1?Number(tick.value):0;
    const since=performance.now();
    const frame=at=>{
      const index=Math.min(frames-1,start+Math.floor(Math.max(0,at-since)*fps/1000));
      if(!displayed||index!==Number(tick.value))paint(index);
      if(index<frames-1)animation=requestAnimationFrame(frame);
      else stop();
    };
    animation=requestAnimationFrame(frame);
  };

  function actions(){
    const clip=saved&&clips.find(selected);
    const canPrint=!!setup.motion?.available;
    const helper=el('help');
    helper.hidden=!!clip||saved&&canPrint;
    helper.textContent=saved?'Enable local film rendering on the Studio host for MP4 output.':
      'Save this design to make an MP4. The preview stays on this device.';
    el('print').hidden=!saved||!canPrint||!!clip;
    el('result').hidden=!clip;
    if(clip){
      el('download').href='/studio/library/assets/'+clip.asset+'/versions/'+clip.id+'/download';
      el('download').hidden=!clip.pinned;
      el('pin').hidden=!!clip.pinned;
      el('cut').hidden=!clip.pinned||!!clip.cut;
      el('edit').hidden=!clip.pinned||!clip.cut;
      el('join').hidden=!film||!clip.pinned||!!clip.lead;
      el('full').hidden=!film||!clip.pinned||!clip.lead;
      if(clip.cut)el('edit').href=setup.home+'/content/cuts/'+clip.cut;
      if(clip.lead)el('full').href=setup.home+'/content/cuts/'+clip.lead;
    }
    el('list').hidden=!saved||!clips.length;
    const choices=el('list').querySelector('div');
    choices.replaceChildren();
    if(saved)for(const row of clips){
      const b=document.createElement('button');
      b.type='button';b.className='quiet';
      b.textContent=moves[row.move]+' · '+row.seconds+'s';
      b.setAttribute('aria-pressed',String(selected(row)));
      b.onclick=()=>{
        move.value=row.move;time.value=row.seconds;
        change();move.focus();
      };
      choices.append(b);
    }
  }
  function change(){
    reset();actions();note.textContent='';
    if(saved)history.replaceState(null,'',hash());
  }
  for(const field of [move,time])field.onchange=change;
  for(const event of ['input','change'])panel.addEventListener(event,e=>e.stopPropagation());

  async function make(action){
    if(!saved||working)return;
    const plan=get();
    const url=setup.base+'/'+setup.parent+'/motion/'+plan.move+'/'+plan.seconds;
    const send=async key=>{
      const res=await fetch(url,{method:'POST',body:new URLSearchParams({action:key}),
        headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(key==='print'?140000:30000)});
      const result=await res.json().catch(()=>null);
      if(!res.ok||!result)throw new Error(result?.error||'Check the selected clip and reopen this title.');
      return result;
    };
    const bar=el('progress');
    const button=el(action),render=action==='print';
    let polling;
    reset();working=true;form.inert=true;
    note.textContent=render?'Rendering the title. Keep this page open.':'Checking the saved clip…';
    if(render){
      bar.hidden=false;bar.max=plan.frames;bar.value=0;
      const poll=async()=>{
        try{
          const result=await send('progress');
          if(working&&result.total===plan.frames)bar.value=result.done;
        }catch{/* The final response carries the verified result. */}
        if(working&&polling)polling=setTimeout(poll,650);
      };
      polling=setTimeout(poll,500);
    }
    let focus=button;
    try{
      const clip=await send(action);
      if(!clip.id||!selected(clip))throw new Error('Reopen the saved title to see its clips.');
      const index=clips.findIndex(selected);
      if(index>=0)clips.splice(index,1);
      clips.unshift(clip);
      actions();
      const link=action==='join'?'full':action==='cut'?'edit':'download';
      focus=el(link);
      note.textContent=link==='download'?'The title clip is pinned in the Library.':'Your rough cut is ready. The source clips are unchanged.';
    }catch(error){
      note.textContent=error.message||'Check the connection and try again.';
    }finally{
      clearTimeout(polling);polling=null;
      working=false;form.inert=false;bar.hidden=true;
      focus.focus();
    }
  }
  for(const key of ['print','pin','cut','join'])el(key).onclick=()=>make(key);
  const start=/^#motion=([a-z]{1,12})-([0-9])$/u.exec(location.hash);
  const resume=start&&recipe(start[1],Number(start[2]));
  if(resume){move.value=resume.move;time.value=String(resume.seconds);}
  function onTab(enter){
    reset();
    if(!setup.parent)return;
    if(enter)history.replaceState(null,'',hash());
    else if(location.hash.startsWith('#motion='))history.replaceState(null,'',location.pathname+location.search);
  }
  return {reset,resume,onTab,fragment:()=>active()?hash():'',busy:()=>working,
    sync(selectedTitle,canPreview){
      saved=selectedTitle;ready=canPreview;
      for(const field of [play,tick,el('still')])field.disabled=!ready;
      show(Math.floor(get().frames/2));
      actions();
    }};
}
