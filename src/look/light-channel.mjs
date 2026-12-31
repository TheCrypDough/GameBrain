// A one-use, project-specific channel between two same-origin Studio tabs.
// No opener, serialized image in the address, clipboard, or persistent cache.
const lifetime=16000;
const bus=(path,key)=>new BroadcastChannel('gb-look-'+path+'-'+key);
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
      let port,timer;
      const stop=()=>{
        clearTimeout(timer);
        port?.close();
        cancel=null;
      };
      cancel=stop;
      function unavailable(){
        stop();
        note.textContent='Allow a new tab on this device and try again, or save the .cube preset.';
      }
      try{
        const path=button.dataset.pairLook;
        const key=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
        port=bus(path,key);
        let sent=false;
        port.onmessage=({data})=>{
          if(!sent&&data==='ready'){
            sent=true;
            try{port.postMessage(version?{image,number,version}:{image,number,light:grade.light,warmth:grade.warmth});}
            catch{unavailable();}
          }else if(sent&&data==='opened'){
            stop();
            note.textContent='Look Studio opened a draft. Save a version in that tab to keep it.';
          }
        };
        port.onmessageerror=unavailable;
        timer=setTimeout(unavailable,lifetime);
        note.textContent='Opening the original B frame and the trial on this device…';
        window.open(path+(version?'/'+version:'?draft=1')+'#light-'+key,'_blank','noopener,noreferrer');
      }catch{unavailable();}
    };
  }
  return {clear,offer};
}

export function acceptLight(endpoint,apply,selected){
  const key=/^#light-([a-f0-9]{32})$/u.exec(location.hash)?.[1];
  const saved=!!selected&&location.pathname===endpoint+'/'+selected&&!location.search;
  if(!key||!saved&&(location.pathname!==endpoint||location.search!=='?draft=1'))return;
  history.replaceState(null,'',saved?location.pathname:endpoint);
  return new Promise((resolve,reject)=>{
    let port,timer;
    const end=()=>{
      window.removeEventListener('pagehide',fail);
      clearTimeout(timer);
      port?.close();
    };
    function fail(){
      end();
      reject(new Error(failed));
    }
    try{
      port=bus(endpoint,key);
      port.onmessage=({data})=>{
        const {image,number}=data??{};
        if((saved?data?.version!==selected:data?.version!==undefined)||!(image instanceof ImageBitmap)||!Number.isSafeInteger(number)||number<1||
           !(image.width===1280&&image.height===720||image.width===720&&image.height===1280)){
          if(image instanceof ImageBitmap)image.close();
          return fail();
        }
        try{
          apply(data);
          port.postMessage('opened');
          end();
          resolve();
        }catch{fail();}
        finally{image.close();}
      };
      port.onmessageerror=fail;
      window.addEventListener('pagehide',fail,{once:true});
      timer=setTimeout(fail,lifetime);
      port.postMessage('ready');
    }catch{fail();}
  });
}
