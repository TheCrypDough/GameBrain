// One picture between same-origin Studio tabs. Each new tab gets a fresh
// key in a fragment (never sent to the host). No opener or persistent cache.
const lifetime=16000;
const channel=(kind,endpoint,key)=>new BroadcastChannel('gb-'+kind+'-'+endpoint+'-'+key);

export function sendStill(kind,endpoint,url,payload,report,expected){
  let port,timer,sent=false;
  function stop(status){
    clearTimeout(timer);
    port?.close();
    if(status)report(status);
  }
  const fail=()=>stop('failed');
  try{
    const key=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
    port=channel(kind,endpoint,key);
    port.onmessage=({data})=>{
      if(!sent&&(data==='ready'||data?.ready===true)){
        // Check the destination layout before sharing pixels.
        if(data.version!==expected){
          port.postMessage('changed');
          return stop('changed');
        }
        sent=true;
        try{port.postMessage(payload);}catch{fail();}
      }else if(sent&&(data==='opened'||data==='failed')){
        stop(data);
      }
    };
    port.onmessageerror=fail;
    timer=setTimeout(fail,lifetime);
    window.open(url+'#'+kind+'-'+key,'_blank','noopener,noreferrer');
  }catch{fail();}
  return ()=>stop();
}

export function receiveStill(kind,endpoint,key,apply,failed,version){
  history.replaceState(null,'',location.pathname);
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
      port=channel(kind,endpoint,key);
      port.onmessage=({data})=>{
        if(data==='changed'){
          end();
          return reject(new Error('This layout changed. Refresh the cut and choose the room again.'));
        }
        const {image,number}=data??{};
        try{
          if(!(image instanceof ImageBitmap)||!Number.isSafeInteger(number)||number<1||
             !(image.width===1280&&image.height===720||image.width===720&&image.height===1280))throw Error();
          // The caller copies the image synchronously.
          apply(data);
          port.postMessage('opened');
          end();
          resolve();
        }catch{
          try{port.postMessage('failed');}finally{fail();}
        }finally{if(image instanceof ImageBitmap)image.close();}
      };
      port.onmessageerror=fail;
      window.addEventListener('pagehide',fail,{once:true});
      timer=setTimeout(fail,lifetime);
      port.postMessage(version===undefined?'ready':{ready:true,version});
    }catch{fail();}
  });
}
