import {sampleLane} from './strip.mjs';

function add(parent,tag,text){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  if(tag==='button'){
    node.className='quiet';
    node.type='button';
  }
  parent.append(node);
  return node;
}

const seconds=ms=>(ms/1000).toFixed(3)+' s';
export function checkTimes(last,mark,check){
  const center=mark??Math.floor(last/2);
  const radius=check.radius??200;
  const times=check.tool==='return'?[center,Math.max(0,last-250),last]:
    mark===null?[0,center,last]:[Math.max(0,center-radius),center,Math.min(last,center+radius)];
  return [...new Set(times)].sort((a,b)=>a-b);
}

function source(page,card,tool,area){
  const set=card.querySelector('[data-clip-set]');
  const link=tool==='register'?page.querySelector('[data-asset-directory]'):
    tool==='references'&&set?set:card.querySelector('[data-clip-version]');
  if(tool==='references'&&!set)add(area,'small','No reference set attached. Check the clip’s source instead.');
  const open=add(area,'a',link===set?'Open original reference set ↗':tool==='register'?'Search asset register ↗':'Open clip version ↗');
  open.href=link.href;
  open.target='_blank';
  open.rel='noopener';
}

async function compare(card,plan,area,signal){
  const {check,mark}=plan;
  const start=Number(card.dataset.in),end=Number(card.dataset.out);
  const times=checkTimes(end-start-1,mark,check);
  const status=add(area,'small','Reading this take…');
  status.setAttribute('role','status');
  try{
    const lane={src:card.dataset.file,start,end,offset:0};
    const frames=await sampleLane(lane,times,signal);
    if(signal.aborted)return;
    const about=check.tool==='return'?'Inspect the last pictures. Test control separately by watching and skipping in the game.':
      check.tool==='flicker'?'Follow one seam across the pictures. Look at the same side each time.':
      'Choose a picture. The large view follows it without moving your main comparison.';
    status.textContent=about;
    const stage=add(area,'figure');
    const caption=add(stage,'figcaption');
    const strip=add(area,'div');
    strip.className='tk-beat';
    const select=index=>{
      for(const [i,button] of [...strip.children].entries())button.setAttribute('aria-pressed',String(i===index));
      const time=times[index];
      const image=frames[index].cloneNode();
      image.getContext('2d').drawImage(frames[index],0,0);
      stage.replaceChildren(image,caption);
      caption.textContent=card.dataset.code+' · '+seconds(time)+(time===mark?' · Saved mark':' from trim start');
    };
    for(const [i,ms] of times.entries()){
      const button=add(strip,'button');
      button.append(frames[i]);
      add(button,'b',ms===mark?'Mark':ms===end-start-1?'End':ms===0?'Start':ms<mark?'Before':mark===null?'Middle':'After');
      add(button,'span',seconds(ms));
      button.onclick=()=>select(i);
    }
    select(mark===null?Math.floor(times.length/2):times.indexOf(mark));
  }catch{
    if(!signal.aborted)status.textContent='Cannot read this clip. Check the pinned version and try again.';
  }
}

function show(page,card,box,reply,signal){
  const heading=add(box,'div');
  heading.className='tk-line';
  add(heading,'strong',card.dataset.code+' · '+(reply.mark===null?'Whole take':seconds(reply.mark)));
  const refresh=add(heading,'button','Refresh');
  refresh.dataset.refreshReplies='';
  if(!reply.rows.length){
    add(box,'p','No shared replies yet. Ask the crew about this decision to prepare a question.');
    return;
  }
  const stage=add(box,'div');
  stage.className='tk-answers';
  for(const {author,body,check} of reply.rows){
    const item=add(stage,'section');
    add(item,'b',author);
    const answer=add(item,'p',body);
    answer.dir='auto';
    if(!check)continue;
    if(['library','references','register'].includes(check.tool)){
      source(page,card,check.tool,item);
      continue;
    }
    if(!reply.pinned||!card.dataset.file){
      add(item,'small','Check the project pin and reopen the shot to try this.');
      continue;
    }
    const launch=card.querySelector('[data-try-take]');
    if(check.tool==='return'&&launch){
      const play=add(item,'button','Try in Signal Keeper');
      play.dataset.tryTake=launch.dataset.tryTake;
    }
    const button=add(item,'button',check.tool==='return'?'Inspect the ending':reply.mark===null?'Compare three pictures':'Compare at mark');
    const area=add(item,'div');
    button.setAttribute('aria-expanded','false');
    let preview;
    button.onclick=()=>{
      area.replaceChildren();
      if(preview){
        preview.abort();
        preview=null;
        button.setAttribute('aria-expanded','false');
      }else{
        preview=new AbortController();
        button.setAttribute('aria-expanded','true');
        compare(card,{mark:reply.mark,check},area,AbortSignal.any([signal,preview.signal]));
      }
    };
  }
}

export function takeReplies(page){
  // Keep one answer sheet live. Collapsing a decision or leaving the page
  // releases its preview pictures and cancels outstanding reads.
  let active;
  function close(){
    if(!active)return;
    const {button,box,controller}=active;
    controller.abort();
    box.replaceChildren();
    box.hidden=true;
    button.setAttribute('aria-expanded','false');
    button.textContent='Show replies';
    active=null;
  }
  page.addEventListener('click',async event=>{
    const control=event.target.closest('[data-responses],[data-refresh-replies]');
    if(!control)return;
    const note=control.closest('.tk-saved'),card=control.closest('[data-take]');
    const button=note.querySelector('[data-responses]'),box=note.querySelector('[data-tk-replies]');
    const hide=active?.button===control;
    close();
    if(hide)return;
    const controller=new AbortController();
    const {signal}=controller;
    active={controller,button,box};
    button.setAttribute('aria-expanded','true');
    button.textContent='Hide replies';
    if(control!==button)button.focus({preventScroll:true});
    box.hidden=false;
    box.textContent='Checking replies…';
    try{
      const response=await fetch(button.dataset.responses,{mode:'same-origin',redirect:'error',signal});
      if(!response.ok)throw Error();
      const data=await response.json();
      if(signal.aborted)return;
      if(data.id!==note.id.slice(9)||data.take!==card.dataset.take)throw Error();
      box.replaceChildren();
      show(page,card,box,data,signal);
    }catch{
      if(!signal.aborted)box.textContent='Could not open replies. Check your connection and try again.';
    }
  });
  page.addEventListener('toggle',event=>{
    if(active&&!event.target.open&&event.target.contains(active.box))close();
  },true);
  window.addEventListener('pagehide',close);
}
