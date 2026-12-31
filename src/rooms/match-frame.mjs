import {sendStill,receiveStill} from '../still-channel.mjs';

export function offerRoom(get){
  const button=get('open-room'),room=get('room'),note=get('room-note');
  if(!button)return;
  const details=get('room-tools'),panel=details.closest('[data-pair]');
  let cancel,loading;
  function stop(){
    cancel?.();
    cancel=null;
    note.textContent='';
  }
  function hide(){
    stop();
    loading?.abort();
    loading=null;
    button.disabled=room.disabled=true;
    room.replaceChildren();
  }
  // Keep locations out of the editor until the creator opens the picker.
  // Hide even a late response after a new comparison or a collapsed panel.
  async function sync(){
    if(!button.onclick||!details.open||!panel.open)return hide();
    if(loading||room.options.length)return;
    const job=loading=new AbortController();
    note.textContent='Finding rooms in this project…';
    try{
      const response=await fetch(location.pathname+'?rooms=1',{headers:{Accept:'application/json'},
        signal:job.signal,redirect:'error',cache:'no-store'});
      if(!response.ok)throw Error();
      const {rooms}=await response.json();
      if(loading!==job)return;
      if(!rooms?.length)throw Error();
      room.replaceChildren(...rooms.map(({space,id,place,name,revision})=>{
        const item=new Option(place+' · '+name+(revision?' · v'+revision:''),space);
        item.dataset.version=id??'';
        return item;
      }));
      room.disabled=button.disabled=false;
      note.textContent='';
    }catch{
      if(loading===job)note.textContent='Close Match B in a room and reopen it to load rooms again.';
    }finally{if(loading===job)loading=null;}
  }
  details.addEventListener('toggle',sync);
  panel.addEventListener('toggle',sync);
  room.onchange=stop;
  function clear(){
    button.onclick=null;
    hide();
  }
  function offer(image,number,frame,fps){
    button.onclick=()=>{
      stop();
      if(!/^(?:design|[a-f0-9-]{36})$/u.test(room.value))return;
      const path=button.dataset.pairOpenRoom+'/'+room.value+'/layout';
      note.textContent='Opening frame '+frame+' in a new tab…';
      cancel=sendStill('room',path,path,{image,number,frame,fps},status=>{
        note.textContent=status==='opened'?'In the new tab, mark a detail on the set and the same point in B.':
          status==='changed'?'This layout changed. Reopen Match B in a room to choose the latest layout.':
          'Check the set has solid details. Allow a new tab and try again with both tabs open.';
      },room.selectedOptions[0].dataset.version);
    };
    sync();
  }
  return {clear,offer};
}

export function openFromEdit(path,version,apply){
  const key=/^#room-([a-f0-9]{32})$/u.exec(location.hash)?.[1];
  if(!key||location.pathname!==path||location.search)return;
  return receiveStill('room',path,key,({image,number,frame,fps})=>{
    if(!Number.isSafeInteger(frame)||frame<0||![24,30].includes(fps))throw Error();
    apply(image,'Shot '+number+' · f'+frame+' · '+fps+' fps · Original B');
  },'Open a walkable room from Compare two frames and keep both tabs open until the picture arrives.',version?.id??'');
}
