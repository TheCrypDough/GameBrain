import {listenForHints} from './film.mjs';

export function hintMonitor(root){
  const get=key=>root.querySelector('[data-hint-'+key+']');
  const bar=get('bar'),toggle=get('toggle'),again=get('again'),live=get('live');
  const preview=get('preview'),space=live.parentElement;
  new IntersectionObserver(([entry])=>{
    space.classList.toggle('lv-hint-away',entry.intersectionRatio<.8);
  },{threshold:[.8]}).observe(space);
  let enabled=true,rows=new Map(),timer,last;
  function clear(){
    clearTimeout(timer);
    live.textContent='';
    if(preview)preview.textContent='';
  }
  function show(row,target=live){
    clear();
    target.textContent=row.text;
    timer=setTimeout(clear,row.ms);
  }
  function listen(){
    clear();last=null;again.disabled=true;
    listenForHints(enabled&&rows.size?events=>{
      if(document.hidden)return;
      const match=events.findLast(event=>rows.has(event));
      if(!match)return;
      last=rows.get(match);
      again.disabled=false;
      show(last);
    }:null);
  }
  // Rewinding and loading an older save must not leave advice from its future.
  const resets='[data-lv-back],[data-lv-restart],[data-q-branch],[data-q-back],[data-q-restart],[data-q-restore],'+
    '[data-life-back],[data-life-rewind],[data-life-open],[data-life-reset],[data-vx-back],[data-vx-reset],[data-vx-recover]';
  root.addEventListener('click',event=>{if(event.target.closest(resets))listen();},true);
  root.querySelector('[data-lv-seek]')?.addEventListener('input',listen);
  again.onclick=()=>{if(enabled&&last)show(last);};
  toggle.onclick=()=>{
    enabled=!enabled;
    toggle.setAttribute('aria-pressed',String(enabled));
    toggle.textContent=enabled?'Hints on':'Hints off';
    listen();
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)listen();});
  window.addEventListener('pagehide',listen);
  return {
    assign(hints){
      rows=new Map(hints.map(row=>[row.event,row]));
      bar.hidden=!rows.size;
      // Reserve the tallest line so an action never moves the touch controls.
      space.replaceChildren(live,...hints.map(row=>{
        const size=document.createElement('span');
        size.setAttribute('aria-hidden','true');
        size.textContent=row.text;
        return size;
      }));
      listen();
    },
    preview:row=>show(row,preview)
  };
}

export function playHints(root){
  const data=root.querySelector('[data-lv-coaching]');
  if(!data)return;
  hintMonitor(root).assign(JSON.parse(data.dataset.lvCoaching));
  data.remove();
}
