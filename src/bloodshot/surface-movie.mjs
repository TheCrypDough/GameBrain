import {printChoice} from './surface-choice.mjs';
import {printLibrary} from './print-host.mjs';

export function surfaceMovie(get,edit){
  const dialog=get('film'),status=get('progress-note'),bar=get('progress');
  const link=get('download'),result=get('result'),close=get('close');
  const choice=printChoice(get,edit),library=printLibrary(get);
  let worker,timer,url;

  function stop(){
    worker?.terminate();
    worker=null;
    clearTimeout(timer);
    bar.hidden=true;
    close.textContent='Back to print';
  }
  function reset(clear=false){
    stop();
    library.reset(clear);
    choice.reset(clear);
    edit.place(get('keep'));
    if(dialog.open)dialog.close();
    result.pause();result.removeAttribute('src');result.load();
    link.removeAttribute('href');
    result.hidden=link.hidden=true;
    if(url)URL.revokeObjectURL(url);
    url=null;
  }
  function fail(reason){
    stop();
    status.textContent=reason;
  }
  function exportMovie({first,mesh,fps},clip,texture,options){
    if(worker||dialog.open)return;
    reset();
    const total=mesh.frames.length;
    bar.max=total;bar.value=0;
    bar.hidden=false;
    status.textContent='Preparing the picture on this device…';
    close.textContent='Cancel render';
    dialog.showModal();
    if(!window.Worker||!window.VideoDecoder||!window.VideoEncoder||!window.OffscreenCanvas){
      fail('Open Studio locally or over HTTPS in a browser with WebCodecs to make the movie.');
      return;
    }
    try{
      const job=worker=new Worker(new URL('./surface-writer.mjs',import.meta.url),{type:'module'});
      const guard=()=>{
        clearTimeout(timer);
        timer=setTimeout(()=>fail('The render stopped responding. Try a shorter selection.'),60000);
      };
      guard();
      job.onerror=e=>{
        e.preventDefault();
        if(job===worker)fail('The local renderer could not start. Check the Studio installation.');
      };
      job.onmessage=({data})=>{
        if(job!==worker)return;
        if(data.error){fail(data.error);return;}
        if(!data.buffer){
          guard();
          bar.value=data.count;
          if(data.count===total||data.count===1||data.count%12===0)
            status.textContent=data.count===total?'Checking the movie…':'Printing frame '+data.count+' of '+total+'…';
          return;
        }
        stop();
        const file=new Blob([data.buffer],{type:'video/mp4'});
        url=URL.createObjectURL(file);
        library.start(file,[fps,total,mesh.reference_frame]);
        choice.start({format:'gamebrain-printed-v1',first,fps,width:mesh.width,height:mesh.height,
          sound:data.sound,hits:data.hits},file,url);
        result.src=link.href=url;
        link.download='printed-f'+first+'-f'+(first+total-1)+'.mp4';
        link.textContent='Download MP4 · '+(data.buffer.byteLength/1048576).toFixed(2)+' MiB';
        result.hidden=link.hidden=false;
        status.textContent=mesh.width+' × '+mesh.height+' · '+fps+' fps · '+
          (data.sound?'With sound':'Silent')+' · '+data.printed+' of '+total+' frames printed.'+
          (get('choice').hidden?' Raise the opacity to make this print playable.':'');
        link.focus({preventScroll:true});
      };
      job.postMessage({clip,mesh,texture,options,fps});
    }catch{
      fail('This browser could not start the local renderer.');
    }
  }
  close.onclick=()=>reset();
  dialog.oncancel=e=>{e.preventDefault();reset();};
  window.addEventListener('pagehide',()=>reset(true));
  return {exportMovie,reset,draft:choice.draft,restore:choice.restore};
}
