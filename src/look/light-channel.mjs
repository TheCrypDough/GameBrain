import {sendStill,receiveStill} from '../still-channel.mjs';

const failed='Open the trial again from Compare two frames. Keep both tabs open until the picture arrives.';

export function offerLight(button,note){
  let cancel;
  function clear(){
    cancel?.();
    note.textContent='';
    button.disabled=true;
    button.onclick=null;
  }
  function offer(image,number,grade,version){
    clear();
    if(!grade)return;
    button.disabled=false;
    button.onclick=()=>{
      cancel?.();
      const path=button.dataset.pairLook;
      const payload=version?{image,number,version}:{image,number,light:grade.light,warmth:grade.warmth};
      note.textContent='Opening the original B frame and the trial on this device…';
      cancel=sendStill('light',path,path+(version?'/'+version:'?draft=1'),payload,status=>{
        note.textContent=status==='opened'?'Look Studio opened a draft. Save a version in that tab to keep it.':
          'Allow a new tab on this device and try again, or save the .cube preset.';
      });
    };
  }
  return {clear,offer};
}

export function acceptLight(endpoint,apply,selected){
  const key=/^#light-([a-f0-9]{32})$/u.exec(location.hash)?.[1];
  const saved=!!selected&&location.pathname===endpoint+'/'+selected&&!location.search;
  if(!key||!saved&&(location.pathname!==endpoint||location.search!=='?draft=1'))return;
  return receiveStill('light',endpoint,key,data=>{
    if(saved?data.version!==selected:data.version!==undefined)throw Error();
    apply(data);
  },failed);
}
