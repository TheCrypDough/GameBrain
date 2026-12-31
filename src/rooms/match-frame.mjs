import {sendStill,receiveStill} from '../still-channel.mjs';

export function offerRoom(get){
  const button=get('open-room'),room=get('room'),note=get('room-note');
  if(!button)return;
  let cancel;
  function stop(){
    cancel?.();
    note.textContent='';
  }
  room.onchange=stop;
  function clear(){
    stop();
    button.onclick=null;
  }
  function offer(image,number,frame,fps){
    button.onclick=()=>{
      stop();
      if(!/^(?:design|[a-f0-9-]{36})$/u.test(room.value))return;
      const path=button.dataset.pairOpenRoom+'/'+room.value+'/layout';
      note.textContent='Opening frame '+frame+' in a new tab…';
      cancel=sendStill('room',path,path,{image,number,frame,fps},status=>{
        note.textContent=status==='opened'?'In the new tab, mark a detail on the set and the same point in B.':
          status==='changed'?'This layout changed. Refresh the cut and choose the room again.':
          'Check the set has solid details. Allow a new tab and try again with both tabs open.';
      },room.selectedOptions[0].dataset.version);
    };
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
