// A link represents one state only. Discard it as soon as the creator
// changes the print, lines or selected films, even during ZIP preparation.
export function printSave(get,snapshot){
  const link=get('project'),pack=get('pack'),status=get('package-note'),panel=get('package');
  let task,printed;
  function clear(){
    task?.abort();task=null;
    if(link.hasAttribute('href'))URL.revokeObjectURL(link.href);
    link.removeAttribute('href');link.hidden=true;
    pack.disabled=false;
    status.textContent='';
  }
  function place(box,file){
    clear();
    printed=file;
    panel.open=false;
    box.append(panel);
    get('includes').textContent=file?'Includes the printed MP4 and a Linux timeline.':'Make the MP4 first to include the finished timeline too.';
  }
  pack.onclick=async()=>{
    clear();
    const state=snapshot();
    if(!state){status.textContent='Wait for the artwork and clip to load.';return;}
    const request=task=new AbortController();
    pack.disabled=true;
    status.textContent='Preparing the project on this device…';
    try{
      const {printArchive}=await import('./surface-package.mjs');
      if(task!==request)return;
      const zip=await printArchive({...state,printed},request.signal,n=>{
        if(task===request)status.textContent='Preparing the project · '+n+'%';
      });
      if(task!==request)return;
      link.download='print-f'+state.track.first+'.zip';
      link.href=URL.createObjectURL(zip);
      link.hidden=false;
      status.textContent=(zip.size/1048576).toFixed(2)+' MiB · Keep this file private.';
      link.focus();
    }catch{
      if(task===request)status.textContent='Could not prepare the ZIP. Try a shorter shot or a smaller picture.';
    }finally{
      if(task===request){task=null;pack.disabled=false;}
    }
  };
  return {clear,place};
}
