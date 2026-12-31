import {followEditor} from './detail-editor.mjs';
import {cameraEditor} from './camera-editor.mjs';
import {position} from './detail-path.mjs';
import {comparePaths,movementTips} from './track-review.mjs';
import {clipRange,trackBox,surfaceBox,pictureFrame} from './follow-window.mjs';
import {surfaceEditor} from './surface-editor.mjs';

const root=document.querySelector('[data-clip-start]');
const get=key=>root.querySelector('[data-qs-'+key+']');
const [form,source,video,aim,play,time,clock,rate,length,sound,method,size,notice,run,stop,edit]=
  ['form','source','video','aim','play','time','clock','rate','length','sound','method','size','notice','run','stop','edit'].map(get);
const film=!!root.querySelector('[data-rf]');
const artwork=root.hasAttribute('data-artwork');
const editor=artwork?surfaceEditor(root,()=>{form.hidden=false;refresh();aim.focus();}):
  film?cameraEditor(root,form.action):followEditor(root,form);
let busy,trials,ready=false,x=500,y=500,cue,tick;
const fixed=()=>method.value==='hold';
const clamp=n=>Math.min(999,Math.max(0,n));
const fps=()=>Number(rate.value);
const seconds=n=>Math.max(0,n).toFixed(2)+' s';
const current=()=>Math.min(Number(time.max),Math.max(0,pictureFrame(video.currentTime,fps())));

function paint(){
  if(!ready)return;
  const {width:w,height:h}=aim;
  const brush=aim.getContext('2d');
  brush.clearRect(0,0,w,h);
  const [l,t,edge]=(artwork?surfaceBox:trackBox)(w,h,x,y,Number(size.value));
  const cx=fixed()?x*w/1000:l+edge/2,cy=fixed()?y*h/1000:t+edge/2;
  const radius=Math.max(5,w/Math.max(1,aim.clientWidth)*14);
  for(const dark of [true,false]){
    brush.lineWidth=radius*(dark ? .38 : .2);
    brush.strokeStyle=dark?'#27180b':'#ffd08a';
    brush.beginPath();
    brush.arc(cx,cy,radius,0,Math.PI*2);
    brush.stroke();
  }
  if(!fixed()){
    brush.lineWidth=radius*.08;
    brush.strokeRect(l,t,edge,edge);
  }
  aim.setAttribute('aria-label',(artwork?'Artwork patch at ':'Ring at ')+Math.round(cx/w*100)+'% across, '+Math.round(cy/h*100)+'% down. Move with arrow keys.');
}
function show(frame){
  time.value=String(frame);
  clock.textContent=seconds(frame/fps());
  time.setAttribute('aria-valuetext',clock.textContent+', frame '+frame);
  cue=clipRange(video.duration,frame,fps(),Number(length.value));
  get('window').textContent=cue?(artwork?(cue.first/cue.fps).toFixed(2)+'–'+seconds(cue.until/cue.fps)+' · '+cue.frames+' frames · '+
    (sound.value==='silent'?'Silent':'Clip sound if present'):
    'Use '+seconds(cue.first/cue.fps)+' to '+seconds(cue.until/cue.fps)+' · '+cue.frames+' frames'):'';
}
function controls(){
  const locked=!!busy;
  for(const el of form.elements)if(el!==stop)el.disabled=locked;
  play.disabled=time.disabled=locked||!ready;
  run.disabled=locked||!ready||!cue||video.seeking;
  run.textContent=artwork?'Track the surface':method.value==='compare'?'Compare paths':fixed()?(film?'Choose framing':'Place the ring'):'Track this detail';
  stop.hidden=!locked;
}
function stopPlaying(){
  cancelAnimationFrame(tick);
  video.pause();
  play.textContent='Play';
}
function refresh(){
  get('box').hidden=fixed();
  get('help').textContent=artwork?'Tap to pause and place the patch. Arrow keys move it. Hold Shift for bigger steps.':fixed()?'Keep the ring in one spot. You can move it between frames in the next step.':
    movementTips[method.value];
  if(ready){
    time.max=String(pictureFrame(video.duration,fps())-1);
    show(video.seeking?Number(time.value):current());
    paint();
  }
  controls();
}
function load(){
  stopPlaying();
  ready=false;
  x=y=500;
  get('landmark').hidden=true;
  notice.textContent='Opening the pinned clip…';
  clock.textContent='';
  get('window').textContent='';
  aim.hidden=true;
  time.value='0';
  video.src=source.selectedOptions[0].dataset.src;
  video.muted=sound.value==='silent';
  video.load();
  refresh();
}
function advance(){
  if(!ready||video.paused)return;
  show(current());
  tick=requestAnimationFrame(advance);
}
video.onloadeddata=()=>{
  if(!video.videoWidth||!video.videoHeight||!Number.isFinite(video.duration)||video.duration*fps()<2){
    notice.textContent='Choose a video with at least two frames and a known duration.';
    return;
  }
  ready=true;
  aim.hidden=false;
  const fit=Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight));
  aim.width=Math.max(2,2*Math.floor(video.videoWidth*fit/2));
  aim.height=Math.max(2,2*Math.floor(video.videoHeight*fit/2));
  const {at,rate:clockRate}=source.selectedOptions[0].dataset;
  if(at!==undefined)rate.value=clockRate;
  notice.textContent='';
  refresh();
  // The cue uses the trimmed movie clock, including the lead-in before B.
  if(at!==undefined){
    if(Number(at)>Number(time.max)){
      notice.textContent=(artwork?'This mark is':'B is')+' outside the available picture. Choose another frame.';
      return;
    }
    get('landmark').hidden=false;
    get('moment').textContent=(artwork?'Patch':'B')+' · frame '+at+' at '+clockRate+' fps';
    const goBack=()=>{
      rate.value=clockRate;refresh();
      seek(Number(at));
    };
    get('return').onclick=goBack;
    goBack();
  }
};
video.onerror=()=>{
  ready=false;
  aim.hidden=true;
  controls();
  notice.textContent='This browser could not play that clip. Try another pinned MP4 or WebM.';
};
video.onpause=()=>{
  cancelAnimationFrame(tick);
  play.textContent='Play';
  if(ready&&!video.seeking&&!busy)show(current());
};
video.onended=()=>show(Number(time.max));
video.onseeking=controls;
video.onseeked=controls;
play.onclick=async()=>{
  if(!video.paused){stopPlaying();return;}
  try{
    if(video.ended||Number(time.value)===Number(time.max))video.currentTime=0;
    await video.play();
    play.textContent='Pause';
    advance();
  }catch{notice.textContent='Try playing that clip again.';}
};
function seek(frame){
  stopPlaying();
  video.currentTime=frame/fps();
  show(frame);
  controls();
}
time.oninput=()=>seek(Number(time.value));
source.onchange=load;
sound.onchange=()=>{video.muted=sound.value==='silent';refresh();};
for(const el of [rate,length,method,size])el.onchange=refresh;
function mark(){
  if(!video.paused||video.ended)show(current());
  stopPlaying();
  paint();
}
aim.onclick=event=>{
  if(!ready||busy||video.seeking)return;
  [x,y]=position(aim,event,1000,1000);
  mark();
};
aim.onkeydown=event=>{
  const axes={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if(!ready||busy||!Object.hasOwn(axes,event.key))return;
  event.preventDefault();
  const [dx,dy]=axes[event.key],step=event.shiftKey?50:5;
  x=clamp(x+step*dx);
  y=clamp(y+step*dy);
  mark();
};
// Staging is reversible. These controls have no form names. The server
// sees only the same allowlisted choices as a manual submission.
let undo,staged;
const offers=[...form.querySelectorAll('[data-qs-offer]')];
function restore(){
  if(!undo)return;
  [method.value,size.value,length.value]=undo;
  const toggle=staged.offer.querySelector('[data-qs-words]');
  if(toggle){
    toggle.checked=false;
    staged.offer.querySelector('[data-qs-word-status]').textContent='';
  }
  undo=staged=null;
  get('undo').hidden=true;
  get('staged').textContent='Restored your settings.';
  refresh();
}
function stagedNotice(){
  const wording=staged.offer.querySelector('[data-qs-words]')?.checked?' Your lines are included.':'';
  get('staged').textContent=(artwork?'The print will open with these settings.':film?'Framing will open in the camera editor.':'Check the action window in the editor.')+wording+' You can still change everything.';
}
for(const offer of offers){
  const settings=JSON.parse(offer.dataset.qsOffer);
  const words=offer.querySelector('[data-qs-words]');
  if(words){
    const lines=[...offer.querySelectorAll('[data-qs-line]')];
    const status=offer.querySelector('[data-qs-word-status]');
    words.onchange=()=>{
      status.textContent=words.checked?'Your lines will open in the editor.':'The editor will open with starter text.';
      if(staged)stagedNotice();
    };
    offer.querySelector('[data-qs-swap]').onclick=()=>{
      const [tap,pass]=['found','missed'].map(k=>lines.find(el=>el.dataset.qsLine===k));
      [tap.value,pass.value]=[pass.value,tap.value];
      status.textContent='Swapped the two outcomes.';
    };
    offer.querySelector('[data-qs-original]').onclick=()=>{
      for(const line of lines)line.value=line.defaultValue;
      status.textContent='Restored the original lines.';
    };
  }
  offer.querySelector('[data-qs-try]').onclick=()=>{
    undo??=[method.value,size.value,length.value];
    const {method:move,patch,duration,ratio,camera,anchor,zoom}=settings;
    if(!artwork)method.value=[...method.options].some(o=>o.value===move)?move:'hold';
    size.value=patch;
    length.value=duration;
    staged={framing:{ratio,camera,anchor,zoom},offer,settings};
    get('undo').hidden=false;
    stagedNotice();
    refresh();
  };
}
if(offers.length){
  get('undo').onclick=()=>{
    const current=staged.offer;
    restore();
    current.querySelector('[data-qs-try]').focus();
  };
  const order=get('order');
  if(order)order.onchange=()=>{
    if(staged)restore();
    offers.forEach((offer,index)=>{offer.hidden=index!==Number(order.value);});
  };
}
function stagedLines(){
  const offer=offers.find(o=>!o.hidden);
  if(!offer?.querySelector('[data-qs-words]')?.checked)return;
  const lines=[...offer.querySelectorAll('[data-qs-line]')];
  return Object.fromEntries(lines.map(line=>[line.dataset.qsLine,line.value.trim().replace(/\s*[\r\n\u2028\u2029]\s*/gu,' ')]));
}
function showPath(data,fields,copy){
  edit.hidden=false;
  const notes=get('notes');
  const from=staged?.offer??(copy?offers.find(o=>!o.hidden):null);
  const advice=from?.querySelector('details').cloneNode(true);
  if(advice)advice.open=false;
  notes.replaceChildren(...(advice?[advice]:[]));
  if(film)editor.fromClip(data,fields,staged?.framing);
  else editor.fromClip(copy?{...data,copy}:data,fields);
  form.hidden=true;
  notice.textContent='';
  edit.querySelector('[data-dt-title]').focus();
}
form.onsubmit=async event=>{
  event.preventDefault();
  if(!ready||busy||video.seeking||!cue)return;
  mark();
  const copy=stagedLines();
  if(copy&&(!copy.prompt||!copy.found||!copy.missed||copy.found===copy.missed||artwork&&!copy.action)){
    const key=!copy.prompt?'prompt':artwork&&!copy.action?'action':!copy.found?'found':'missed';
    const offer=offers.find(o=>!o.hidden);
    offer.querySelector('[data-qs-word-status]').textContent=artwork?'Write a question, an action label and two different outcomes.':'Give the player a prompt and two different outcomes.';
    offer.querySelector('[data-qs-line="'+key+'"]').focus();
    return;
  }
  const fields=new URLSearchParams(new FormData(form));
  fields.set('frame',String(cue.mark));
  fields.set('area',[x,y,size.value].join(','));
  const task=busy=new AbortController();
  controls();
  notice.textContent=method.value==='compare'?'Checking three paths on this shot…':fixed()?'Preparing the short clip…':'Following the detail through the shot…';
  try{
    const response=await fetch(form.action,{method:'POST',body:fields,signal:task.signal,headers:{Accept:'application/json'},redirect:'error'});
    const data=await response.json();
    if(busy!==task)return;
    if(!response.ok)throw Error(data.error||'Check the pinned video and try again.');
    if(artwork){
      const offer=staged?.offer??(copy?offers.find(o=>!o.hidden):null);
      editor.start(data,fields,{copy,settings:staged?.settings,notes:offer?.querySelector('details')});
      form.hidden=true;
      notice.textContent='';
      return;
    }
    if(data.paths){
      form.hidden=true;
      notice.textContent='';
      trials=comparePaths(root,data,(choice,mode)=>{
        fields.set('method',mode);
        trials=null;
        showPath(choice,fields,copy);
      },()=>{
        trials=null;
        form.hidden=false;
        aim.focus();
      });
      return;
    }
    // Browsers may include an audio tail. The host uses the picture duration.
    if(data.mark!==cue.mark||data.fps!==cue.fps||data.points?.length!==data.frames||
      data.frames<2||data.frames>Number(length.value)*cue.fps||data.first>data.mark||data.first+data.frames<=data.mark)
      throw Error('Check the frame rate and length of the pinned clip.');
    showPath(data,fields,copy);
  }catch(error){
    if(task===busy)notice.textContent=error.message;
  }finally{
    if(task===busy){busy=null;controls();}
  }
};
stop.onclick=()=>{
  busy?.abort();
  busy=null;
  notice.textContent='Canceled. Choose another moment or try again.';
  controls();
  run.focus();
};
get('again').onclick=()=>{
  editor.reset();
  edit.hidden=true;
  get('change').open=false;
  form.hidden=false;
  refresh();
  aim.focus();
};
new ResizeObserver(paint).observe(aim);
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopPlaying();trials?.pause();editor.quiet()}});
window.addEventListener('pagehide',()=>{busy?.abort();stopPlaying();trials?.pause();editor.quiet();});
load();
