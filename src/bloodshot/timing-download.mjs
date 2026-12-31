import {timingFiles} from './timing-files.mjs';

// Stream the MP4 in bounded chunks without decoding it or building a second
// full movie array. Only user-selected markers can enter the text files.
export async function timingProject(movie,sheet,size,signal,progress){
  const {Zip,ZipPassThrough,strToU8}=await import('../cast/fflate.module.js');
  signal.throwIfAborted();
  const parts=[];
  let complete=false;
  const archive=new Zip((err,data,last)=>{
    if(err)throw err;
    if(data.length)parts.push(data);
    if(last)complete=true;
  });
  function create(name){
    const stream=new ZipPassThrough(name);
    stream.mtime=new Date(2000,0,1);
    archive.add(stream);
    return stream;
  }
  for(const [name,text] of Object.entries(timingFiles(sheet,size)))
    create(name).push(strToU8(text),true);
  const stream=create('preview.mp4'),stride=1024*1024;
  for(let at=0;at<movie.size;at+=stride){
    const bytes=await movie.slice(at,at+stride).arrayBuffer();
    signal.throwIfAborted();
    stream.push(new Uint8Array(bytes),at+stride>=movie.size);
    progress(Math.min(100,Math.round(100*(at+stride)/movie.size)));
  }
  archive.end();
  if(!complete)throw Error('Incomplete ZIP');
  return new Blob(parts,{type:'application/zip'});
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
