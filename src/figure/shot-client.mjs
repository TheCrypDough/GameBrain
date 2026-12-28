import {framing,shotTime,formats} from './shot.mjs';

const root=document.querySelector('[data-actor-shot]');
const el=name=>root.querySelector('[data-shot-'+name+']');
const all=name=>root.querySelectorAll('[data-shot-'+name+']');
const {url,id,figure,shot:original,printing,film:loaded,base}=JSON.parse(root.dataset.actorShot);
const shot=structuredClone(original);
let clock=shotTime(figure,shot),index=0,side='start',picture,film=loaded;
let running=false,dirty=false,busy=false,raf,saving=false,pending,progress='';
const state=el('state'),error=el('error'),slider=el('time');
const fail=message=>{error.textContent=message;error.scrollIntoView({block:'nearest'});};

function paint(){
  el('current').textContent=String(index+1).padStart(2,'0')+' / '+clock.frames;
  slider.value=index+1;
  picture?.(index,shot);
}
function stop(){
  running=false;
  cancelAnimationFrame(raf);
  el('play').textContent='Play';
}
function seek(n){
  stop();
  index=(n+clock.frames)%clock.frames;paint();
}
el('play').onclick=()=>{
  if(running){stop();return;}
  const start=performance.now()-index*1000/clock.fps;
  running=true;el('play').textContent='Pause';
  function next(now){
    if(!running)return;
    const frame=Math.max(0,Math.floor((now-start)*clock.fps/1000))%clock.frames;
    if(frame!==index){index=frame;paint();}
    raf=requestAnimationFrame(next);
  }
  raf=requestAnimationFrame(next);
};
slider.oninput=()=>seek(slider.valueAsNumber-1);
for(const button of all('step'))button.onclick=()=>seek(index+Number(button.dataset.shotStep));
function availability(){
  dirty=JSON.stringify(shot)!==JSON.stringify(original);
  const ready=id&&!dirty;
  const show=film?.pinned&&ready;
  state.textContent=busy?progress:dirty?'Unsaved framing · Save a new shot before rendering.':
    !id?'Private preview · Save the camera move.':film?show?'Rendered · In this project':'Movie saved · Pin to use here':
    printing?'Camera saved · Ready to render.':'Camera saved · Enable the Library and film rendering on your Studio host.';
  el('save').disabled=busy||id&&!dirty;
  el('render').hidden=!(ready&&!film&&printing);
  el('pin').hidden=!(ready&&film&&!film.pinned);
  el('cut').hidden=!show||!!film?.cut;
  el('editor').hidden=!show||!film.cut;
  el('file').hidden=el('finished').hidden=!show;
  for(const name of ['render','cut','pin'])el(name).disabled=busy;
  if(show){
    if(film.cut)el('editor').href=base+'/content/cuts/'+film.cut;
    const asset='/studio/library/assets/'+film.asset+'/versions/'+film.id;
    if(el('movie').getAttribute('src')!==asset+'/preview')el('movie').src=asset+'/preview';
    el('file').href=asset+'/download';
  }else el('movie').pause();
}
function controls(){
  clock=shotTime(figure,shot);
  slider.max=clock.frames;
  el('info').textContent=clock.width+' × '+clock.height+' · '+(clock.frames/24).toFixed(2)+' s · 24 fps';
  el('screen').dataset.shotScreen=shot.frame;
  for(const node of all('option'))node.value=shot[node.dataset.shotOption];
  for(const button of all('point'))button.setAttribute('aria-pressed',side===button.dataset.shotPoint);
  for(const input of all('angle')){
    const key=input.dataset.shotAngle;
    input.value=shot[side][key];
    root.querySelector('[data-shot-value="'+key+'"]').textContent=input.value+(['shift','zoom','rise'].includes(key)?'%':'°');
  }
  availability();
}
function endpoint(){
  controls();
  seek(side==='start'?0:clock.frames-1);
}
for(const node of all('option'))node.oninput=()=>{
  const key=node.dataset.shotOption;
  shot[key]=key==='repeats'?Number(node.value):node.value;
  endpoint();
};
for(const node of all('point'))node.onclick=()=>{side=node.dataset.shotPoint;endpoint();};
for(const node of all('angle'))node.oninput=()=>{
  shot[side][node.dataset.shotAngle]=node.valueAsNumber;
  endpoint();
};
el('hold').onclick=()=>{
  const {yaw,pitch,zoom,shift,rise}=framing(shot,index,clock);
  shot.start={yaw:Math.round(yaw),pitch:Math.round(pitch),zoom:Math.round(zoom*100),shift:Math.round(shift*100),rise:Math.round(rise*100)};
  shot.end={...shot.start};controls();seek(index);
};
el('reset').onclick=()=>{Object.assign(shot,structuredClone(original));side='start';endpoint();};

async function request(path,body){
  const response=await fetch(path,{headers:{accept:'application/json'},...(body&&{method:'POST',body:new URLSearchParams(body)})});
  if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Sign in again in another tab, then retry.');
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'Check your shot and try again.');
  return result;
}
el('save').onclick=async()=>{
  if(busy)return;
  busy=true;saving=true;stop();
  error.textContent='';progress='Saving shot…';availability();
  root.inert=true;
  try{
    const key=JSON.stringify(shot);
    if(pending?.key!==key)pending={id:crypto.randomUUID(),key};
    const saved=await request(url,{data:JSON.stringify({id:pending.id,shot})});
    dirty=false;
    location.assign(url+'/'+saved.id);
  }catch(err){
    saving=false;busy=false;root.inert=false;availability();fail(err.message);
  }
};
async function finish(action){
  if(busy||dirty||!id)return;
  stop();busy=true;error.textContent='';
  const render=action==='print';
  progress=render?'Rendering locally…':'Updating project…';
  availability();
  const buttons=[...all('option'),...all('angle'),el('hold'),el('reset')];
  for(const node of buttons)node.disabled=true;
  let timer,watching=true;
  async function watch(){
    try{
      const job=await request(url+'/'+id,{action:'progress'});
      if(job.total&&watching){
        progress='Rendering · '+job.done+' / '+job.total+' frames';availability();
      }
    }catch{ /* The render response is authoritative. */ }
    if(watching)timer=setTimeout(watch,1350);
  }
  try{
    if(render)timer=setTimeout(watch,950);
    const result=await request(url+'/'+id,{action});
    if(result.shot!==id)throw new Error('Reopen this shot before continuing.');
    film=result;
  }catch(err){fail(err.message);}
  finally{
    watching=false;clearTimeout(timer);
    for(const node of buttons)node.disabled=false;
    busy=false;availability();
  }
}
for(const [name,action] of [['render','print'],['cut','cut'],['pin','pin']])el(name).onclick=()=>finish(action);
const more=el('more');
if(more)more.onclick=async()=>{
  more.disabled=true;
  try{
    const rows=await request(url+'/history/'+more.dataset.shotMore);
    for(const row of rows.slice(0,15)){
      const item=document.createElement('li'),link=document.createElement('a');
      link.textContent='Shot '+row.number+' · '+formats[row.frame][0]+' · '+(row.printed?'Rendered':'Camera saved');
      link.href=url+'/'+row.id;item.append(link);root.querySelector('[data-ac-list]').append(item);
    }
    if(rows.length<=15)more.hidden=true;
    else more.dataset.shotMore=rows[14].number;
  }catch(err){fail(err.message);}
  finally{more.disabled=false;}
};
window.addEventListener('beforeunload',event=>{
  if(dirty||busy&&!saving){event.preventDefault();event.returnValue=true;}
});
window.addEventListener('pageshow',event=>{if(event.persisted&&busy)location.reload();});
window.addEventListener('pagehide',event=>{stop();if(!event.persisted)picture?.close();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
el('movie').onplay=stop;
endpoint();
for(const item of [...all('option'),...all('angle')])item.disabled=false;
root.inert=false;
const fallback=root.querySelector('[data-ac-fallback]');
try{
  const {setup}=await import('./shot-frame.mjs');
  picture=setup({figure,shot},el('canvas'),.75);
  paint();fallback.hidden=true;
}catch{
  fallback.textContent='This preview needs WebGL 2. The saved shot can still render on a compatible host.';
  el('play').disabled=true;
}
