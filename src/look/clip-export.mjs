export function clipExport(get,look,player){
  const dialog=get('lx-box'),start=get('lx-render'),sound=get('lx-audio'),format=get('lx-format');
  const notice=get('lx-status'),link=get('lx-link'),movie=get('lx-result'),progress=get('lx-progress');
  const cancel=get('lx-cancel'),close=get('lx-close'),entry=get('lx-export');
  let file,job,resource,timer,ready=false;

  function busy(active){
    progress.hidden=cancel.hidden=!active;
    format.disabled=sound.disabled=active;
    start.disabled=active||!ready;
    close.hidden=active;
    if(active)progress.value=0;
  }
  function stop(){
    clearTimeout(timer);
    job?.terminate();job=null;
    busy(false);
  }
  function clear(){
    notice.textContent='';
    if(resource){
      movie.pause();movie.removeAttribute('src');movie.load();movie.hidden=true;
      link.hidden=true;link.removeAttribute('href');
      URL.revokeObjectURL(resource);resource=null;
    }
  }
  function reset(){
    stop();clear();
    file=null;ready=false;entry.hidden=true;
    if(dialog.open)dialog.close();
  }
  function fail(reason){
    stop();notice.textContent=reason;
  }
  entry.onclick=()=>{
    if(!file)return;
    player.pause();clear();
    const {start:from,end}=player.range();
    get('lx-range').textContent=from.toFixed(2)+' – '+end.toFixed(2)+' s · '+(end-from).toFixed(2)+' seconds';
    ready=false;format.value='auto';sound.checked=false;
    if(end-from<.1||end-from>30)notice.textContent='Use Set loop points to choose 0.1 to 30 seconds, then open Export clip again.';
    else if(!window.VideoEncoder||!window.VideoDecoder||!window.OffscreenCanvas||!window.Worker)
      notice.textContent='Open Studio on localhost or over HTTPS in a browser with WebCodecs to export a clip.';
    else ready=true;
    busy(false);dialog.showModal();
  };
  start.onclick=()=>{
    if(job||!file||!ready)return;
    clear();busy(true);
    notice.textContent='Checking the selected tracks…';
    try{
      const worker=new Worker(new URL('./clip-writer.mjs',import.meta.url),{type:'module'});
      job=worker;
      const watchdog=()=>{
        clearTimeout(timer);
        timer=setTimeout(()=>fail('The render stalled. Try a shorter range or another format.'),90000);
      };
      watchdog();
      worker.onerror=event=>{
        event.preventDefault();
        if(job===worker)fail('The local renderer is unavailable. Check the Studio installation and reopen the page.');
      };
      worker.onmessage=({data})=>{
        if(job!==worker)return;
        if(data.error){fail(data.error);return;}
        if(!data.buffer){
          watchdog();progress.value=data.percent;
          if(data.percent===0||data.percent%10===0)notice.textContent='Grading on this device · '+data.percent+'%';
          return;
        }
        stop();
        const {buffer,ext,width,height,count}=data;
        resource=URL.createObjectURL(new Blob([buffer],{type:'video/'+ext}));
        movie.src=link.href=resource;
        movie.hidden=link.hidden=false;
        link.download='gamebrain-graded.'+ext;
        link.textContent='Download '+ext.toUpperCase()+' · '+(buffer.byteLength/1048576).toFixed(2)+' MB';
        notice.textContent=width+' × '+height+' · '+count+' frames · '+(sound.checked?'With sound':'Silent')+'. Download before closing.';
        link.focus({preventScroll:true});
      };
      const {grade,palette}=look;
      worker.postMessage({file,...player.range(),look:{grade,palette},sound:sound.checked,format:format.value});
    }catch{fail('This browser could not start the local renderer.');}
  };
  sound.onchange=format.onchange=clear;
  cancel.onclick=()=>fail('Render canceled. Your source and look are unchanged.');
  close.onclick=()=>dialog.close();
  dialog.addEventListener('cancel',event=>{
    if(job){event.preventDefault();cancel.click();}
  });
  dialog.addEventListener('close',()=>{if(!dialog.open){stop();clear();}});
  window.addEventListener('pagehide',()=>{stop();clear();if(dialog.open)dialog.close();});
  return {reset,open(item){file=item;entry.hidden=false;}};
}
