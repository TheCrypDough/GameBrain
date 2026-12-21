import { addPhotos } from './upload.mjs';
import { inspect } from './inspection.mjs';

const root=document.querySelector('[data-reconstruction]');
const path=root.dataset.path;
const by=name=>root.querySelector('[data-'+name+']');
async function post(url,body,signal){
  let response;
  try{response=await fetch(url,{method:'POST',body,signal,redirect:'error'});}
  catch{throw new Error('Studio could not be reached. Check your connection and sign in again.');}
  if(!response.headers.get('content-type')?.startsWith('application/json'))throw new Error('Reopen this private set and check your sign-in.');
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||'Review the selected photos and try again.');
  return data;
}

function selection(){
  const list=by('order'),items=()=>[...list.children];
  const box=li=>li.querySelector('input');
  const selected=()=>items().filter(v=>box(v).checked);
  const update=()=>{
    let n=0,total=0;
    for(const li of items()){
      const active=box(li).checked;
      li.querySelector('[data-number]').textContent=active?String(++n):'–';
      if(active)total+=Number(li.dataset.bytes);
      li.classList.toggle('rc-in',active);
    }
    by('counter').textContent=n+' selected · '+(total/1048576).toFixed(1)+' MiB';
  };
  const params=new URL(location.href).searchParams;
  if(params.has('select')){
    const ids=params.get('select').split(',');
    const rows=new Map(items().map(li=>[li.dataset.version,li]));
    items().forEach(li=>box(li).checked=false);
    const picked=ids.map(i=>rows.get(i)).filter(Boolean);
    for(const li of picked)box(li).checked=true;
    list.prepend(...picked);
    if(params.get('practice')==='1')by('job').elements.fov.value='75';
    history.replaceState(null,'',path+'#choose-pass');
  }
  const thumbs=by('thumbs');
  // Decode one image at a time. Keep only small canvases while sorting.
  // Large sets wait for explicit selection before transferring any originals.
  let current;
  function previews(show){
    current?.abort();
    current=new AbortController();
    const {signal}=current;
    thumbs.setAttribute('aria-pressed',String(show));
    const all=items();
    const mib=all.reduce((s,li)=>s+Number(li.dataset.bytes),0)/1048576;
    thumbs.textContent=show?'Hide previews':'Show previews · '+Math.ceil(mib)+' MiB';
    for(const li of all)li.querySelector('canvas')?.remove();
    if(!show||!globalThis.createImageBitmap)return;
    const pending=new Set();
    let busy=false;
    const screen=new IntersectionObserver(entries=>{
      for(const entry of entries){
        if(entry.isIntersecting)pending.add(entry.target);else pending.delete(entry.target);
      }
      render();
    },{root:list,rootMargin:'90px'});
    async function render(){
      if(busy)return;
      busy=true;
      try{
        while(pending.size&&!signal.aborted){
          const li=pending.values().next().value;
          pending.delete(li);
          screen.unobserve(li);
          try{
            const res=await fetch(li.dataset.view,{redirect:'error',signal});
            if(!res.ok)continue;
            const bitmap=await createImageBitmap(await res.blob(),{resizeWidth:144,resizeQuality:'medium'});
            try{
              if(signal.aborted)break;
              const canvas=document.createElement('canvas');
              canvas.width=bitmap.width;canvas.height=bitmap.height;
              canvas.setAttribute('aria-hidden','true');
              canvas.getContext('2d').drawImage(bitmap,0,0);
              li.querySelector('[data-number]').after(canvas);
            }finally{bitmap.close();}
          }catch{/* View can still open an original in the browser. */}
        }
      }finally{busy=false;}
    }
    signal.addEventListener('abort',()=>screen.disconnect(),{once:true});
    for(const li of all)screen.observe(li);
  }
  thumbs.hidden=!globalThis.createImageBitmap;
  thumbs.addEventListener('click',()=>previews(thumbs.getAttribute('aria-pressed')!=='true'));
  previews(items().reduce((n,li)=>n+Number(li.dataset.bytes),0)<=20*1048576);
  const dialog=by('dialog'),img=dialog.querySelector('img');
  dialog.addEventListener('close',()=>img.removeAttribute('src'));
  list.addEventListener('change',update);
  list.addEventListener('click',event=>{
    const li=event.target.closest('li');
    if(!li)return;
    if(event.target.matches('[data-see]')){
      img.src=li.dataset.view;
      img.alt=li.querySelector('label').innerText;
      dialog.querySelector('p').textContent=img.alt;
      dialog.showModal();return;
    }
    if(event.target.matches('[data-earlier]')&&li.previousElementSibling)list.insertBefore(li,li.previousElementSibling);
    else if(event.target.matches('[data-later]')&&li.nextElementSibling)list.insertBefore(li.nextElementSibling,li);
    else return;
    event.target.focus({preventScroll:true});
    li.scrollIntoView({block:'nearest'});
    update();
  });
  by('all').addEventListener('click',()=>{items().forEach((li,i)=>box(li).checked=i<48);update();});
  by('none').addEventListener('click',()=>{items().forEach(li=>box(li).checked=false);update();});
  update();
  return ()=>JSON.stringify(selected().map(({dataset:{version,revision}})=>({version,revision})));
}

function work(job,order){
  const training=job.hasAttribute('data-train'),stop=by('stop'),notice=by('state');
  let controller;
  stop.addEventListener('click',()=>controller?.abort());
  job.addEventListener('submit',async event=>{
    event.preventDefault();
    if(controller)return;
    const body=new URLSearchParams(new FormData(job));
    if(!training)body.set('order',order());
    const controls=[...root.querySelectorAll('button:enabled,input:enabled,select:enabled')].filter(b=>b!==stop);
    controls.forEach(b=>b.disabled=true);
    controller=new AbortController();
    stop.hidden=false;
    const start=Date.now();
    const prefix=training?'Training the matched views':'Finding shared details and camera positions';
    const tick=()=>{notice.textContent=prefix+' · '+Math.floor((Date.now()-start)/1000)+' s. Keep this tab open.';};
    tick();
    const timer=setInterval(tick,1000);
    try{
      const {capture}=await post(job.action,body,controller.signal);
      location.assign(path+'/'+capture+(job.dataset.showExtra?'?extra='+job.dataset.showExtra:''));
    }catch(e){
      notice.textContent=controller.signal.aborted?'Stopped. Check saved passes before retrying.':e.message;
    }finally{
      clearInterval(timer);
      controls.forEach(b=>b.disabled=false);
      controller=null;
      stop.hidden=true;
    }
  });
}


function locate(form){
  const dialog=by('new-view'),select=form.elements.photo,preview=by('sample-preview');
  const stop=by('cancel-locate'),notice=by('locate-state');
  let controller;
  function display(){
    if(!dialog.open)return;
    preview.src=select.selectedOptions[0].dataset.preview;
    preview.hidden=false;
  }
  preview.onerror=()=>{preview.hidden=true;};
  dialog.addEventListener('toggle',display);
  select.addEventListener('change',display);
  display();
  stop.addEventListener('click',()=>controller?.abort());
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(controller)return;
    const fields=new URLSearchParams(new FormData(form));
    fields.set('revision',select.selectedOptions[0].dataset.revision);
    controller=new AbortController();
    const controls=[...root.querySelectorAll('button:enabled,input:enabled,select:enabled')].filter(b=>b!==stop);
    controls.forEach(b=>b.disabled=true);
    stop.hidden=false;
    notice.textContent='Matching the extra photo to fixed points on the host…';
    try{
      const {id}=await post(form.action,fields,controller.signal);
      location.assign(location.pathname+'?extra='+id);
    }catch(e){
      notice.textContent=controller.signal.aborted?'Stopped. Reload to see any check that already finished.':e.message;
    }finally{
      controls.forEach(b=>b.disabled=false);
      controller=null;stop.hidden=true;
    }
  });
}

if(by('add-photos')||by('add-view'))addPhotos(root,path,post);
if(by('locate'))locate(by('locate'));
if(by('report'))inspect(by('report'));
if(by('job'))work(by('job'),by('order')?selection():null);
for(const item of root.querySelectorAll('[data-wait]'))item.disabled=false;
