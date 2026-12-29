import {prepare} from '../light-table/pictures.mjs';

// Only the connected Motion editor imports this module. Preview one pinned
// image at a time. A preview is not proof that the version is still pinned.
export function projectDrawings(at,{pause,importOne}){
  const desk=at('pins');
  if(!desk)return;
  const versions=at('versions'),search=at('filter'),status=at('credit');
  let options=[];
  const canvas=at('pinned'),append=at('append'),swap=at('swap');
  const ctx=canvas.getContext('2d');
  let controller,ready='',target={bg:false,count:0,index:0};
  function sync(next=target){
    target=next;
    const {bg,count,index}=target;
    append.hidden=bg&&!!count;
    append.textContent=bg?'Add backdrop':count?'Append drawing':'Add drawing';
    swap.hidden=!count;
    swap.textContent=bg?'Replace backdrop':'Replace drawing '+(index+1);
    swap.disabled=append.disabled=!ready||ready!==versions.value;
  }
  async function file(id,signal){
    const response=await fetch(desk.dataset.artPins+id,{signal,cache:'no-store',redirect:'error'});
    if(!response.ok)throw new Error('Could not open that pinned still. Check its format and project pin.');
    const blob=await response.blob();
    if(!['image/png','image/jpeg'].includes(blob.type)||blob.size>4194304)
      throw new Error('Choose a pinned PNG or JPEG up to 4 MB.');
    return blob;
  }
  async function preview(){
    controller?.abort();
    ready='';
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const item=versions.selectedOptions[0];
    sync();
    if(!desk.open||!item){
      status.textContent=desk.open?'No matching pictures.':'';
      return;
    }
    pause();
    status.textContent='Opening picture…';
    controller=new AbortController();
    const {signal}=controller;
    const own=controller,timeout=setTimeout(()=>own.abort(),20000);
    let picture;
    try{
      const blob=await file(item.value,signal);
      picture=await prepare(blob);
      if(controller?.signal!==signal||!desk.open||item.value!==versions.value)return;
      if(signal.aborted)throw new Error('Reopen this picture to try again.');
      const scale=Math.min(canvas.width/picture.width,canvas.height/picture.height);
      const w=picture.width*scale,h=picture.height*scale;
      ctx.drawImage(picture.canvas,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
      status.textContent=[item.dataset.rights,item.dataset.credit].filter(Boolean).join(' · ')||'Check usage rights before sharing.';
      ready=item.value;
      sync();
    }catch(error){
      if(controller?.signal===signal&&desk.open)status.textContent=signal.aborted?'Reopen this picture to try again.':error.message;
    }finally{
      clearTimeout(timeout);
      if(picture)picture.canvas.width=picture.canvas.height=1;
    }
  }
  async function apply(replace){
    if(!ready||ready!==versions.value)return;
    const id=ready;
    const before=status.textContent;
    status.textContent='Checking the library version…';
    const result=await importOne(()=>file(id,AbortSignal.timeout(20000)),replace);
    if(ready===id)status.textContent=result?before:at('message').textContent;
  }
  const picker=at('picker'),reload=at('reload'),summary=at('pinned-count');
  function cancel(){
    controller?.abort();
    controller=null;
    ready='';
    ctx.clearRect(0,0,canvas.width,canvas.height);
    sync();
  }
  function filter(){
    const previous=versions.value,query=search.value.trim().toLowerCase();
    versions.replaceChildren(...options.filter(item=>item.text.toLowerCase().includes(query)));
    if(previous&&[...versions.options].some(item=>item.value===previous))versions.value=previous;
    if(!ready||ready!==versions.value)preview();
  }
  async function list(){
    pause();
    cancel();
    const active=new AbortController();
    controller=active;
    const timer=setTimeout(()=>active.abort(),20000);
    picker.hidden=true;
    reload.disabled=true;
    status.textContent='Checking the project Library…';
    summary.textContent='';
    try{
      const response=await fetch(location.pathname+'?pictures=1',{redirect:'error',cache:'no-store',signal:active.signal});
      if(!response.ok)throw new Error();
      const {pins}=await response.json();
      if(controller!==active||!desk.open)return;
      options=pins.map(({id,title,label,rights,credit})=>{
        const option=new Option(title+' · '+label+' · '+id.slice(0,6),id);
        option.dataset.rights=rights??'';
        option.dataset.credit=credit??'';
        return option;
      });
      summary.textContent=' · '+options.length;
      if(!options.length){
        status.textContent='Pin a PNG or JPEG in this project, then refresh the pictures here.';
        versions.replaceChildren();
        return;
      }
      picker.hidden=false;
      filter();
    }catch{
      if(controller===active)status.textContent='Could not list pictures. Refresh to try again.';
    }finally{
      clearTimeout(timer);
      if(desk.open&&(controller===active||!picker.hidden))reload.disabled=false;
    }
  }
  desk.ontoggle=()=>{if(desk.open)list();else cancel();};
  reload.onclick=list;
  versions.onchange=preview;
  search.oninput=filter;
  append.onclick=()=>apply(false);
  swap.onclick=()=>apply(true);
  return sync;
}
