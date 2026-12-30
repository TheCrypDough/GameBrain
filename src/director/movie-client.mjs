const root=document.querySelector('[data-dm-editor]');
const field=name=>root.querySelector('[data-dm-'+name+']');
const rows=JSON.parse(root.dataset.rows),files=JSON.parse(root.dataset.files);
const assets=new Map(files.map(item=>[item.id,item]));
const end=rows.at(-1).end;
const modes=[...root.querySelectorAll('[data-dm-mode]')];
const reuse=[...document.querySelectorAll('[data-dm-reuse]')];
const list=field('list'),status=field('status'),make=field('make'),review=field('check');
const cancel=field('cancel');
const drafts=new Map();
const saved=new Set(reuse.map(button=>button.dataset.dmReuse));
let mode=modes.length?'one':'shots',stamp='',active,preview;

function stop(){
  if(!preview)return;
  preview.video.pause();
  preview.button.textContent='Preview range';
  preview=null;
}
function changed(){
  stop();
  stamp='';
  review.hidden=false;
  make.hidden=field('saved').hidden=true;
  status.textContent='';
}
function sources(assembly=mode,slots=list.children){
  const choices=[];
  for(const el of slots){
    const file=assets.get(el.querySelector('select').value);
    if(!file)return;
    const from=el.querySelector('[type="number"]');
    if(file.video&&!from.validity.valid)return;
    choices.push({placement:el.placement,picture:file.video?
      {clip:file.id,from:from.valueAsNumber,sound:el.querySelector('[type="checkbox"]').checked}:file.id});
  }
  return {mode:assembly,choices};
}
function unsaved(assembly){
  const slots=assembly===mode?[...list.children]:drafts.get(assembly);
  if(!slots?.some(slot=>slot.querySelector('select').value))return false;
  return !saved.has(JSON.stringify(sources(assembly,slots)));
}
function hasChanges(){
  return ['shots','one'].some(unsaved);
}
window.addEventListener('beforeunload',event=>{
  if(!hasChanges())return;
  event.preventDefault();
  event.returnValue=true;
});
function refreshAfterSave(selection,url){
  saved.add(JSON.stringify(selection));
  if(!hasChanges()){
    location.assign(url);
    return;
  }
  const link=field('saved');
  link.href=url;
  link.hidden=false;
  make.hidden=review.hidden=true;
  status.textContent='Your movie is ready. The other edit is still open here.';
  link.focus();
}
function refresh(){
  changed();
  review.disabled=!sources();
}

function slot(row,i,prior){
  const el=document.createElement('div');
  el.className='dm-slot';
  el.placement=row.placement;
  const count=row.end-row.start;
  const name=mode==='one'?'Opening':'Shot '+(i+1);
  el.innerHTML=`<div class="dm-still"><span>+</span></div>
    <div class="dm-controls">
      <div class="sl-between"><strong></strong><small></small></div>
      <select><option value="">Choose footage</option></select>
      <div class="dm-clip" hidden>
        <label>Start frame <input type="number" value="0" min="0" max="999999" step="1" required></label>
        <label><input type="checkbox"> Include sound</label>
        <button type="button" class="quiet">Preview range</button>
      </div>
      <small data-range></small>
    </div>`;
  const find=selector=>el.querySelector(selector);
  const still=find('.dm-still'),select=find('select'),clip=find('.dm-clip'),detail=find('[data-range]');
  const from=find('[type="number"]'),sound=find('[type="checkbox"]'),play=find('button');
  find('strong').textContent=name+(row.title?' · '+row.title:'');
  find('small').textContent='Frames '+row.start+'–'+(row.end-1)+' · '+count+' at 24 fps';
  select.setAttribute('aria-label',name+' source');
  from.setAttribute('aria-label',name+' start frame');
  sound.setAttribute('aria-label',name+' include sound');
  for(const file of files){
    if(mode==='one'&&!file.video)continue;
    select.add(new Option((file.video?'Video':'Still')+' · '+file.title+' · '+file.label,file.id));
  }
  let player;
  function timing(){
    stop();
    play.disabled=!from.validity.valid;
    if(!from.validity.valid){
      detail.textContent='Enter a whole start frame from 0 to 999999.';
      return;
    }
    const first=from.valueAsNumber;
    detail.textContent='Source frames '+first+'–'+(first+count-1)+(sound.checked?' · With sound':' · Muted');
    if(player){
      player.muted=!sound.checked;
      if(player.readyState>0)player.currentTime=first/24;
    }
  }
  function choose(picture){
    stop();
    if(player){
      player.removeAttribute('src');
      player.load();
      player=null;
    }
    still.textContent='+';
    detail.textContent='';
    const file=assets.get(select.value);
    clip.hidden=!file?.video;
    if(!file)return;
    const element=document.createElement(file.video?'video':'img');
    if(file.video){
      from.value=String(picture?.from??0);
      sound.checked=picture?.sound===true;
      player=element;
      player.preload='metadata';
      player.playsInline=true;
      player.onloadedmetadata=()=>{if(player===element&&from.validity.valid)element.currentTime=from.valueAsNumber/24;};
      player.onended=()=>{if(preview?.video===element)stop();};
      timing();
    }else{
      element.alt='';
      detail.textContent='Hold for '+count+' frames';
    }
    element.onerror=()=>{
      if(still.contains(element))detail.textContent='No browser preview. Check footage on the Studio host.';
    };
    still.replaceChildren(element);
    element.src='/studio/library/assets/'+file.assetId+'/versions/'+file.id+'/preview';
  }
  play.onclick=()=>{
    const same=preview?.video===player;
    stop();
    if(same||!player||!from.validity.valid)return;
    const end=(from.valueAsNumber+count)/24;
    timing();
    const current=preview={button:play,video:player};
    play.textContent='Pause';
    const tick=()=>{
      if(preview!==current)return;
      if(player.currentTime>=end){stop();return;}
      requestAnimationFrame(tick);
    };
    player.play().then(tick).catch(()=>{
      if(preview!==current)return;
      stop();
      detail.textContent='Video preview unavailable here. Check the file on the Studio host.';
    });
  };
  select.onchange=()=>{choose();refresh();};
  from.oninput=sound.onchange=()=>{timing();refresh();};
  if(prior){
    select.value=prior.clip??prior;
    choose(prior);
  }
  return el;
}

function switchTo(next,selection){
  stop();
  if(list.children.length)drafts.set(mode,[...list.children]);
  mode=next;
  for(const b of modes)b.setAttribute('aria-pressed',String(b.dataset.dmMode===mode));
  field('hint').textContent=mode==='one'?
    'Choose a finished edit that matches this board. Its start frame becomes frame 0. Check the alignment yourself.':
    'Choose each placement separately. Source frames count from zero at 24 fps. Stills hold until the next cut.';
  const windows=mode==='one'?[{placement:null,start:0,end}]:rows;
  const slots=selection?undefined:drafts.get(mode);
  list.replaceChildren(...(slots??windows.map((row,i)=>slot(row,i,selection?.choices[i].picture))));
  refresh();
}
for(const button of modes)button.onclick=()=>switchTo(button.dataset.dmMode);
for(const button of reuse)button.onclick=()=>{
  const selection=JSON.parse(button.dataset.dmReuse);
  if(unsaved(selection.mode)&&!window.confirm('Replace the unsaved footage choices for this mode?'))return;
  switchTo(selection.mode,selection);
  list.querySelector('select').focus();
};

function busy(value){
  field('fields').disabled=review.disabled=make.disabled=value;
  for(const button of reuse)button.disabled=value;
  cancel.hidden=!value;
}
async function progress(task){
  try{
    const r=await fetch(root.dataset.clock,{signal:task.signal});
    const at=await r.json();
    if(at&&task===active&&at.total>0)status.textContent='Rendering · '+at.done+' of '+at.total+' frames';
  }catch{/* The save response alone can confirm success. */}
}

async function submit(print){
  const selection=sources();
  if(!selection||active||print&&!stamp)return;
  stop();
  const task=active=new AbortController();
  busy(true);
  status.textContent=print?'Making your opening and two endings…':'Checking pins, picture and sound…';
  const timer=print?setInterval(()=>progress(task),1300):null;
  try{
    const response=await fetch(root.dataset.target,{method:'POST',signal:task.signal,
      headers:{Accept:'application/json'},body:new URLSearchParams({data:JSON.stringify(selection),stamp:print?stamp:''})});
    const result=await response.json().catch(()=>({}));
    if(!response.ok||print&&!result.saved){
      changed();
      status.textContent=result.error??(result.status===409?'Check that the renderer is free and your sources and approval are current.':
        'Reopen this frame and check the selection, approval and Studio connection.');
      return;
    }
    if(result.location){
      refreshAfterSave(selection,result.location);
      return;
    }
    if(!result.stamp||result.frames!==end)throw Error();
    stamp=result.stamp;
    review.hidden=true;
    make.hidden=false;
    status.textContent='Ready · '+end+' frames. Only your selected picture, enabled sound and audience text travel with this edit.';
  }catch{
    changed();
    status.textContent=task.signal.aborted?'Stopped waiting. Reload to check for a saved movie.':'Connection lost. Reload to check private screenings.';
  }finally{
    clearInterval(timer);
    active=null;
    busy(false);
    if(!make.hidden)make.focus({preventScroll:true});
  }
}
review.onclick=()=>submit(false);
make.onclick=()=>submit(true);
cancel.onclick=()=>active?.abort();
window.addEventListener('pagehide',()=>{stop();active?.abort();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
switchTo(mode);
