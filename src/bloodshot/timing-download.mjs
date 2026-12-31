import {timingFiles} from './timing-files.mjs';
import {localArchive} from './local-archive.mjs';

export function timingProject(movie,sheet,size,signal,progress){
  return localArchive({...timingFiles(sheet,size),'preview.mp4':movie},signal,progress);
}

export function timingDownload(get,video,readSheet){
  let movie,job;
  const start=get('package'),link=get('save-pack'),state=get('pack-note');
  function clear(){
    job?.abort();
    job=undefined;
    if(link.hasAttribute('href'))URL.revokeObjectURL(link.href);
    link.removeAttribute('href');
    link.hidden=true;
    start.hidden=false;
    start.disabled=!movie||!video.videoWidth;
    state.textContent='';
  }
  video.addEventListener('loadedmetadata',()=>{if(movie&&!job)start.disabled=!video.videoWidth;});
  start.onclick=async()=>{
    if(!movie||job||!video.videoWidth)return;
    video.pause();
    clear();
    const task=job=new AbortController();
    const sheet=readSheet();
    start.disabled=true;
    state.textContent='Preparing the preview and timing on this device…';
    try{
      const zip=await timingProject(movie,sheet,[video.videoWidth,video.videoHeight],task.signal,n=>{
        state.textContent='Preparing the timing project · '+n+'%';
      });
      if(job!==task)return;
      link.href=URL.createObjectURL(zip);
      link.download='sound-cues-f'+sheet.first+'-f'+(sheet.until-1)+'.zip';
      link.hidden=false;
      start.hidden=true;
      state.textContent='Ready to save · '+(zip.size/1048576).toFixed(1)+' MiB';
      link.focus({preventScroll:true});
    }catch{
      if(job===task){
        state.textContent='Could not prepare the ZIP. Try a shorter preview or save the timing and MP4 separately.';
        start.disabled=false;
      }
    }finally{if(job===task)job=undefined;}
  };
  return {load(blob){movie=blob;clear();},clear};
}
