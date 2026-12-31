import {correctionDesk,joints} from './pose-adjust.mjs';
import {compareSides,reflectTake,opposite} from './pose-sides.mjs';
import {wave,validateMotion,styles} from './pose-take.mjs';
import {openVideo,traceVideo} from './pose-reader.mjs';
import {drawPose,actorStage} from './pose-stage.mjs';

const root=document.querySelector('[data-pose-desk]');
const el=name=>root.querySelector('[data-'+name+']');
const video=el('video'),source=el('source'),slider=el('frame');
const buttons=[...root.querySelectorAll('button,input,select')].filter(x=>x!==el('stop'));
const status=el('status');
let original,mirrored=false,take,sourceFile,fit,stage,index=0,clock,work,overlay=true;
const editor=correctionDesk(el,{
  current:()=>take,original:()=>original,mirrored:()=>mirrored,index:()=>index,locked:()=>!!work,note:tell,
  move(data,i){
    release();original=data;take=mirrored?reflectTake(original):original;
    reviewNotes();
    update();focusPose(i);
    tell('Trace updated. Fit in 3D to review it. A previously pinned take stays unchanged.');
  },
  review:focusPose,repaint:()=>paint(index,false)
});
// The written plan never opens a local file or starts a trace. Applying it
// is available only between selecting a section and tracing that section.
function planControls(){
  const offers=[...root.querySelectorAll('[data-move-offer]')];
  if(!offers.length)return;
  const choose=el('move-order'),inspect=el('move-inspect'),apply=el('move-try');
  const message=el('move-status'),undo=el('move-undo');
  let selected,prior;
  function refresh(){
    const phase=fit?.saved?'play':sourceFile?take?'fit':'start':'stage';
    for(const item of selected.querySelectorAll('[data-move-cue]'))item.hidden=item.dataset.moveCue!==phase;
    inspect.hidden=!fit;
  }
  function select(){
    selected=offers[Number(choose?.value??0)];
    for(const offer of offers)offer.hidden=offer!==selected;
    const {inspect:k}=JSON.parse(selected.dataset.moveOffer);
    inspect.textContent='Inspect '+joints[k].toLowerCase();
    inspect.onclick=()=>{if(fit&&!work)editor.inspect(fit,Number(k));};
    if(message)message.textContent='';
    refresh();sideCheck();
  }
  if(choose)choose.onchange=select;
  select();
  function clear(){
    prior=null;
    if(undo)undo.hidden=true;
    if(message)message.textContent='';
  }
  if(apply){
    const duration=el('duration'),rate=el('rate'),start=el('start'),style=el('style');
    function set(length,fps,footwork,at){
      duration.value=length;rate.value=fps;
      if(style){style.value=footwork;describeStyle();}
      resetSection();
      start.value=at;seek();
    }
    apply.onclick=()=>{
      if(take||!sourceFile||work)return;
      const {takeLength,sampleRate,footwork}=JSON.parse(selected.dataset.moveOffer);
      const length=[...duration.options].filter(o=>!o.disabled&&+o.value<=+takeLength).at(-1).value;
      prior??={length:duration.value,rate:rate.value,footwork:style?.value,start:start.value};
      const at=start.value;
      set(length,sampleRate,footwork,at);
      undo.hidden=false;
      message.textContent=[
        length===takeLength?'Using the crew’s timing.':'This clip fits '+length+' seconds of the proposed '+takeLength+'.',
        at!==start.value?'Start moved earlier to fit.':'',
        style?styles[footwork]+' footwork for the 3D fit.':'Enable Bloodshot for footwork.'
      ].filter(Boolean).join(' ');
    };
    undo.onclick=()=>{
      if(take||!sourceFile||!prior||work)return;
      set(prior.length,prior.rate,prior.footwork,prior.start);
      clear();
      message.textContent='Previous settings restored.';
      apply.focus({preventScroll:true});
    };
    for(const control of [duration,rate,start])control.addEventListener('input',()=>{message.textContent='';});
  }
  return {refresh,clear};
}
const plan=planControls();
function focusPose(n){
  if(!take||work)return;
  paused();
  overlay=true;
  el('overlay').setAttribute('aria-pressed','true');
  el('only').setAttribute('aria-pressed','false');
  update();
  paint(typeof n==='number'?n:index);
}
const urls=[];
function tell(text,error=false){
  status.textContent=text;
  status.toggleAttribute('data-error',error);
}
function paused(){
  if(clock)cancelAnimationFrame(clock);
  clock=0;
  video.pause();
  el('play').textContent='Play';
}
function update(){
  el('player').hidden=!take;
  el('demo').setAttribute('aria-pressed',String(!sourceFile));
  el('edit').hidden=!take;
  if(el('window')){
    el('window').hidden=!sourceFile||!!take;
    el('reselect').hidden=!sourceFile||!take;
    el('advice').hidden=!!fit;
  }
  if(el('style-note'))el('style-note').hidden=!!fit;
  el('step').hidden=!take;
  el('export').hidden=!fit;
  el('overlay').hidden=!take||!sourceFile;
  if(el('save'))el('save').hidden=!!fit?.saved;
  if(el('links'))el('links').hidden=!fit?.saved;
  if(el('title'))el('title').readOnly=!!fit?.saved;
  const ready=!!fit?.rig;
  el('turn').hidden=el('only').hidden=el('figure').hidden=!ready;
  source.parentElement.hidden=ready&&el('only').getAttribute('aria-pressed')==='true';
  if(el('solve'))el('solve').textContent=fit?'Fit again':'Fit in 3D';
  for(const item of buttons)item.disabled=!!work;
  el('stop').hidden=!work||work.keeping;
  el('report').hidden=!fit;
  el('side-limit').hidden=!fit;
  el('side').hidden=!take;
  plan?.refresh();
  editor.mark();
}
function release(){
  paused();
  stage?.clear();
  fit=null;
  editor.compare(null);
  el('only').setAttribute('aria-pressed','false');
  for(const url of urls.splice(0))URL.revokeObjectURL(url);
  for(const key of ['glb','bvh','film','game','asset'])el(key)?.removeAttribute('href');
}
function seek(){
  if(!sourceFile)return;
  const t0=Number(el('start').value);
  const now=t0+(take?index/take.fps:0);
  video.currentTime=Math.min(now,video.duration-.001);
  el('time').value=t0.toFixed(2);
}
function paint(n,follow=true){
  if(!take)return;
  index=Math.max(0,Math.min(take.frames.length-1,n));
  slider.value=index;
  slider.setAttribute('aria-valuetext','Pose '+(index+1)+' of '+take.frames.length);
  el('clock').value=(index+1)+' / '+take.frames.length;
  if(follow)seek();
  const practice=!sourceFile;
  drawPose(source,practice||overlay?take.frames[index]:null,{
    active:editor.mark(),practice,mirrored,projected:overlay?fit?.projection[index]:null,
    trail:practice?take.frames.slice(Math.max(0,index-14),index).map(row=>row[mirrored?6:5]):null
  });
  if(fit?.rig)stage.draw(index/take.fps);
}
// Measurement stays in the browser. The plan can name a side to check,
// but only the creator can reflect or re-fit a performance.
function sideCheck(){
  const area=el('side'),button=el('reflect'),note=el('side-note'),reach=el('reach');
  area.hidden=!take;
  if(!take)return;
  const goal=root.querySelector('[data-move-offer]:not([hidden])')?.dataset.lead;
  const joint=Number(Object.keys(joints).find(k=>joints[k]===goal))||5;
  const signal=compareSides(take,joint);
  const differs=!!goal&&!!signal&&joint!==signal.k;
  note.toggleAttribute('data-diff',differs);
  const prefix=goal?'Your choice · '+goal+'. ':'';
  note.textContent=prefix+(signal?'The actor’s '+joints[signal.k].toLowerCase()+' travels farther in the picture.':
    'Compare both sides by eye. Mirroring swaps the whole performance.');
  reach.hidden=!signal;
  if(signal){
    reach.textContent='See pose '+(signal.i+1);
    reach.onclick=()=>{
      el('joint').value=String(signal.k);
      focusPose(signal.i);
      source.scrollIntoView({block:'nearest'});
    };
  }
  button.setAttribute('aria-pressed',String(mirrored));
  button.textContent=mirrored?'Restore side':'Mirror take';
  el('label').textContent=mirrored?'Mirrored':sourceFile?'Original':'Practice wave';
}
function originalSide(){
  mirrored=false;
  video.removeAttribute('data-reflected');
}
el('reflect').onclick=()=>{
  if(work||!take)return;
  release();
  mirrored=!mirrored;
  video.toggleAttribute('data-reflected',mirrored);
  take=mirrored?reflectTake(original):original;
  el('joint').value=String(opposite(Number(el('joint').value)));
  reviewNotes();
  focusPose(index);
  tell((mirrored?'Sides swapped. ':'Original sides restored. ')+(el('solve')?'Fit in 3D to try this version. ':'')+'The source is unchanged.');
};
function reviewNotes(){
  sideCheck();
  const {attention,worst}=validateMotion(take);
  el('check').hidden=el('warning').hidden=!worst;
  el('check').textContent='Check pose '+(attention+1);
  el('check').onclick=()=>focusPose(attention);
  el('warning').textContent=worst?'Check pose '+(attention+1)+'. '+worst+' of 17 points are uncertain or outside the picture. Review hidden hands and feet before keeping.':'';
  el('coach').textContent=sourceFile?'Compare the wrists and feet with the picture. Red segments need a closer look.':
    'Play the wave. Notice when the hand changes direction, then fit it to an actor.';
}
function setTake(data){
  plan?.clear();
  release();
  originalSide();
  original=take=data;
  editor.reset();
  overlay=true;
  el('overlay').setAttribute('aria-pressed','true');
  source.width=take.width;source.height=take.height;
  slider.max=take.frames.length-1;
  el('joint').value='5';
  reviewNotes();
  if(el('title'))el('title').value=sourceFile?'Movement study':'Practice wave';
  update();
  paint(sourceFile?0:29);
}
function clearSource(){
  plan?.clear();
  release();
  if(sourceFile)URL.revokeObjectURL(sourceFile.url);
  video.removeAttribute('src');video.load();video.hidden=true;
  originalSide();sourceFile=original=take=null;
  if(el('file'))el('file').value='';
}
function demo(){
  clearSource();setTake(wave());tell('');
}
function play(){
  if(clock){paused();seek();return;}
  if(!take)return;
  if(index===take.frames.length-1)paint(0);
  const start=performance.now()-index*1000/take.fps;
  if(sourceFile)video.play().catch(()=>{if(clock){paused();tell('Use the slider to step through this clip.',true);}});
  function tick(){
    const elapsed=sourceFile?video.currentTime-Number(el('start').value):(performance.now()-start)/1000;
    const frame=Math.round(elapsed*take.fps);
    if(frame>=take.frames.length-1||sourceFile&&video.ended){
      paused();paint(take.frames.length-1);return;
    }
    if(frame!==index)paint(frame,false);
    clock=requestAnimationFrame(tick);
  }
  el('play').textContent='Pause';
  clock=requestAnimationFrame(tick);
}
async function busy(title,fn,keeping=false){
  if(work)return;
  paused();
  const task=work={controller:new AbortController(),keeping},signal=task.controller.signal;
  update();tell(title);
  try{await fn(signal);}
  catch(error){
    if(signal.aborted)tell('Stopped. Nothing new was kept.');
    else tell(error.message||'Please try this section again.',true);
  }finally{if(task===work){work=null;update();}}
}
function resetSection(){
  paused();
  release();originalSide();original=take=null;
  editor.reset();
  el('warning').hidden=true;
  const length=Number(el('duration').value);
  el('start').max=Math.floor((sourceFile.duration-length)*100)/100;
  el('label').textContent='Original';
  el('coach').textContent='Choose the start of one action. Keep a little stillness on either side.';
  el('check').hidden=true;
  drawPose(source,null);seek();update();tell('');
}
if(el('file')){
  el('reselect').onclick=resetSection;
  el('pick').onclick=()=>el('file').click();
  el('file').onchange=()=>{
    const file=el('file').files[0];
    if(!file)return;
    busy('Opening on this device…',async signal=>{
      clearSource();
      const url=URL.createObjectURL(file);
      try{
        const size=await openVideo(video,url,signal);
        sourceFile={url,...size};
        video.hidden=false;
        source.width=size.width;source.height=size.height;
        el('start').value=0;
        for(const option of el('duration').options)option.disabled=Number(option.value)>size.duration;
        el('duration').value=size.duration>=3?'3':'2';
        resetSection();
        el('window').scrollIntoView({block:'nearest'});
      }catch(error){URL.revokeObjectURL(url);demo();throw error;}
    });
  };
  el('duration').onchange=el('rate').onchange=el('start').oninput=resetSection;
  el('trace').onclick=()=>busy('Starting the local detector…',async signal=>{
    const data=await traceVideo({video,...sourceFile,start:Number(el('start').value),
      seconds:Number(el('duration').value),fps:Number(el('rate').value),signal,
      draw(row,i,count){
        drawPose(source,row);
        if(i%6===0)tell('Tracing pose '+(i+1)+' / '+count+' on this device…');
      }
    });
    setTake(data);
    tell('Review the trace. Fit in 3D sends only the movement and timing to your Studio host.');
    el('player').scrollIntoView({block:'nearest'});
  });
}
el('demo').onclick=demo;
el('stop').onclick=()=>work?.controller.abort();
el('prev').onclick=()=>{paused();paint(index-1);};
el('next').onclick=()=>{paused();paint(index+1);};
el('play').onclick=play;
slider.oninput=()=>{paused();paint(slider.valueAsNumber);};
el('overlay').onclick=()=>{overlay=!overlay;el('overlay').setAttribute('aria-pressed',String(overlay));paint(index,false);};
el('turn').onclick=()=>{el('turn').textContent=stage.turn()?'Front view':'Side view';};
el('only').onclick=()=>{
  const solo=el('only');
  solo.setAttribute('aria-pressed',String(solo.getAttribute('aria-pressed')!=='true'));update();
};

async function request(signal,extra={}){
  const body=new URLSearchParams({style:el('style').value,take:JSON.stringify(take),...extra});
  const response=await fetch(location.pathname,{method:'POST',body,headers:{Accept:'application/json'},signal,redirect:'error'});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'Please reopen your project.');
  signal.throwIfAborted();
  return result;
}
function download(key,base64,type){
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([bytes],{type}));
  urls.push(url);el(key).href=url;
  return bytes.buffer;
}
function describeStyle(){
  const notes={
    steady:'Use for a planted gesture. The solver smooths small shakes and estimates foot contact.',
    ground:'Try a step or turn. Check the planted foot for sliding.',
    direct:'Try airborne moves. The fit follows the image without estimating depth travel.'
  };
  el('style-note').textContent=notes[el('style').value];
}
if(el('style')){
  describeStyle();
  el('style').onchange=()=>{describeStyle();release();reviewNotes();update();paint(index);tell('Fit the new footwork to preview it.');};
  el('solve').onclick=()=>busy('Fitting on the Studio host…',async signal=>{
    const result=await request(signal);
    release();
    work.keeping=true;
    el('stop').hidden=true;
    fit=result;
    editor.compare(fit);
    const bytes=download('glb',fit.glb,'model/gltf-binary');
    download('bvh',fit.bvh,'application/octet-stream');
    el('report').textContent='Half the visible points fit within '+fit.residual.median.toFixed(1)+' pixels of the trace. Check the picture for accuracy.';
    el('look').textContent=styles[el('style').value]+' · 3D';
    try{
      stage??=await actorStage(el('rig'));
      await stage.show(bytes);
      fit.rig=true;
      tell(el('warning').hidden?'Take ready. You can play, step or change the angle.':'Review the uncertain poses before you pin.');
    }catch{
      tell('3D preview unavailable on this device. Check the white rings or download the actor.',true);
    }
    update();paint(index);
    root.querySelector('.gmp-view').scrollIntoView({block:'nearest'});
    el('coach').textContent='The white rings show where the 3D actor lands over the trace. Check the wrists and feet, especially on turns.';
  });
}
if(el('save'))el('save').onclick=()=>{
  const title=el('title').value.trim();
  if(!title){el('title').focus();tell('Name this take to keep it.',true);return;}
  busy('Checking the reviewed motion before pinning…',async signal=>{
    const item=await request(signal,{keep:fit.digest,title});
    fit.saved=true;
    el('game').href=location.pathname.split('/content/')[0]+'/actors/practice/game?performance='+item.versionId;
    el('film').href=location.pathname.split('/content/')[0]+'/film-stage?performance='+item.versionId;
    el('asset').href='/studio/library/assets/'+item.assetId;
    tell('Pinned to this project. Open on Film Stage or try the gesture on a game actor.');
  },true);
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)paused();});
window.addEventListener('pagehide',event=>{
  paused();
  if(event.persisted)return;
  work?.controller.abort();
  clearSource();stage?.close();
});
demo();
