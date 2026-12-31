import {followEditor} from './detail-editor.mjs';
import {cameraEditor} from './camera-editor.mjs';
import {position} from './detail-path.mjs';
import {comparePaths,movementTips} from './track-review.mjs';
import {clipRange,trackBox} from './follow-window.mjs';

const root=document.querySelector('[data-clip-start]');
const get=key=>root.querySelector('[data-qs-'+key+']');
const [form,source,video,aim,play,time,clock,rate,length,sound,method,size,notice,run,stop,edit]=
  ['form','source','video','aim','play','time','clock','rate','length','sound','method','size','notice','run','stop','edit'].map(get);
const film=!!root.querySelector('[data-rf]');
const editor=film?cameraEditor(root,form.action):followEditor(root,form);
let busy,trials,ready=false,x=500,y=500,cue,tick;
const fixed=()=>method.value==='hold';
const clamp=n=>Math.min(999,Math.max(0,n));
const fps=()=>Number(rate.value);
const seconds=n=>Math.max(0,n).toFixed(2)+' s';
const current=()=>Math.min(Number(time.max),Math.max(0,Math.floor(video.currentTime*fps()+.00001)));

function paint(){
  if(!ready)return;
  const {width:w,height:h}=aim;
  const brush=aim.getContext('2d');
  brush.clearRect(0,0,w,h);
  const [l,t,edge]=trackBox(w,h,x,y,Number(size.value));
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
  aim.setAttribute('aria-label','Ring at '+Math.round(cx/w*100)+'% across, '+Math.round(cy/h*100)+'% down. Move with arrow keys.');
}
function show(frame){
  time.value=String(frame);
  clock.textContent=seconds(frame/fps());
  time.setAttribute('aria-valuetext',clock.textContent+', frame '+frame);
  cue=clipRange(video.duration,frame,fps(),Number(length.value));
  get('window').textContent=cue?'Use '+seconds(cue.first/cue.fps)+' to '+seconds(cue.until/cue.fps)+' · '+cue.frames+' frames':'';
}
function controls(){
  const locked=!!busy;
  for(const el of form.elements)if(el!==stop)el.disabled=locked;
  play.disabled=time.disabled=locked||!ready;
  run.disabled=locked||!ready||!cue||video.seeking;
  run.textContent=method.value==='compare'?'Compare paths':fixed()?(film?'Choose framing':'Place the ring'):'Track this detail';
  stop.hidden=!locked;
}
function stopPlaying(){
  cancelAnimationFrame(tick);
  video.pause();
  play.textContent='Play';
}
function refresh(){
  get('box').hidden=fixed();
  get('help').textContent=fixed()?'Keep the ring in one spot. You can move it between frames in the next step.':
    movementTips[method.value];
  if(ready){
    time.max=String(Math.floor(video.duration*fps()+.00001)-1);
    show(video.seeking?Number(time.value):current());
    paint();
  }
  controls();
}
function load(){
  stopPlaying();
  ready=false;
  x=y=500;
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
  aim.width=Math.round(video.videoWidth*fit);
  aim.height=Math.round(video.videoHeight*fit);
  notice.textContent='';
  refresh();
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
time.oninput=()=>{
  stopPlaying();
  const frame=Number(time.value);
  video.currentTime=frame/fps();
  show(frame);
  controls();
};
source.onchange=load;
sound.onchange=()=>{video.muted=sound.value==='silent';};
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
function showPath(data,fields){
  edit.hidden=false;
  editor.fromClip(data,fields);
  form.hidden=true;
  notice.textContent='';
  edit.querySelector('[data-dt-title]').focus();
}
form.onsubmit=async event=>{
  event.preventDefault();
  if(!ready||busy||video.seeking||!cue)return;
  mark();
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
    if(data.paths){
      form.hidden=true;
      notice.textContent='';
      trials=comparePaths(root,data,(choice,mode)=>{
        fields.set('method',mode);
        trials=null;
        showPath(choice,fields);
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
    showPath(data,fields);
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
