import {sampleLane} from '../register/strip.mjs';

// A contact sheet is local to a single results page. Read one decoder
// at a time and never make an upload, poster file or permanent proxy.
export function contactSheet(root,get,list,small){
  const toggle=get('frames');
  if(!toggle)return ()=>{};
  const status=get('frame-count');
  const cache=new Map();
  let task,timer,rows=[];
  function stop(){
    clearTimeout(timer);
    task?.abort();
    task=null;
  }
  function offscreen(){
    return document.hidden||get('pair')?.open||small.matches&&root.hasAttribute('data-show');
  }
  async function load(){
    const run=task=new AbortController();
    let failed=0;
    for(const [i,{file,box}] of rows.entries()){
      if(run.signal.aborted)return;
      if(box.firstChild?.tagName==='CANVAS')continue;
      status.textContent='Loading frame '+(i+1)+' of '+rows.length+'…';
      try{
        const {id,asset,mark}=file;
        const side={src:'/studio/library/assets/'+asset+'/versions/'+id+'/preview',start:0,offset:0,end:Infinity};
        const [picture]=await sampleLane(side,seconds=>{
          const known=Number.isFinite(seconds)&&seconds>0;
          if(mark&&(!known||Math.abs(seconds-mark.frames/mark.fps)>.11))throw Error('Check marked frames');
          const time=mark?(mark.frame+.25)/mark.fps:known?seconds/2:0;
          return [time*1000];
        },run.signal);
        if(run.signal.aborted)return;
        box.replaceChildren(picture);
        cache.set(id,picture);
      }catch{
        if(run.signal.aborted)return;
        box.textContent='No frame';
        failed++;
      }
    }
    status.textContent=failed?failed+' unavailable. Open the clip to check.':'';
  }
  function resume(){
    stop();
    if(rows.length&&!offscreen())timer=setTimeout(load,200);
    else status.textContent='';
  }
  function paint(files){
    stop();
    status.textContent='';
    const on=toggle.getAttribute('aria-pressed')==='true';
    const keep=new Set(on?files.map(f=>f.id):[]);
    for(const key of cache.keys())if(!keep.has(key))cache.delete(key);
    rows=[];
    list.classList.toggle('fp-stills',on);
    toggle.disabled=files.length===0&&!on;
    for(const [i,el] of [...list.children].entries()){
      el.querySelector('.fp-still')?.remove();
      if(!on)continue;
      const box=document.createElement('span'),file=files[i];
      box.className='fp-still';
      box.setAttribute('aria-hidden','true');
      box.append(cache.get(file.id)??'…');
      el.prepend(box);
      rows.push({file,box});
    }
    resume();
  }
  let page=[];
  toggle.onclick=()=>{
    const on=toggle.getAttribute('aria-pressed')!=='true';
    toggle.setAttribute('aria-pressed',String(on));
    paint(page);
  };
  if(get('pair'))new MutationObserver(resume).observe(get('pair'),{attributes:true,attributeFilter:['open']});
  window.addEventListener('pagehide',stop);
  window.addEventListener('pageshow',resume);
  document.addEventListener('visibilitychange',resume);
  small.addEventListener('change',resume);
  new MutationObserver(resume).observe(root,{attributes:true,attributeFilter:['data-show']});
  return files=>{page=files;paint(files)};
}
