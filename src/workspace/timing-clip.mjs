// The selected file and its name never leave this page. Refuse playlist
// files, keep media reads on blob URLs, and release the file when replaced.
export function localClip(get,pause,refresh){
  const input=get('file'),drop=get('remove'),media=get('media'),box=get('footage'),movie=get('movie');
  let url,ready=false;
  function clear(){
    ready=false;
    box.hidden=drop.hidden=movie.hidden=true;
    movie.onloadedmetadata=movie.onerror=movie.onseeked=null;
    if(url){
      movie.pause();
      movie.removeAttribute('src');
      movie.load();
      URL.revokeObjectURL(url);
    }
    url=undefined;
    input.value='';
    media.textContent='';
  }
  drop.onclick=()=>{pause();clear();};
  input.onchange=()=>{
    const file=input.files[0];
    if(!file)return;
    pause();
    clear();
    if(!['video/mp4','video/webm','video/quicktime'].includes(file.type)){
      media.textContent='Choose an MP4, WebM or QuickTime file this browser can read.';
      return;
    }
    drop.hidden=false;
    media.textContent='Opening local clip…';
    url=URL.createObjectURL(file);
    movie.onloadedmetadata=()=>{
      if(movie.currentSrc!==url)return;
      if(!Number.isFinite(movie.duration)||movie.duration<=0){
        clear();
        media.textContent='Choose a clip with a fixed duration.';
        return;
      }
      ready=true;
      refresh();
    };
    movie.onerror=()=>{
      if(!movie.error)return;
      clear();
      media.textContent='This browser could not decode the clip. Try an MP4 or WebM.';
    };
    movie.src=url;
  };
  window.addEventListener('pagehide',clear);
  return (position,fps)=>{
    if(!ready)return;
    const time=position/fps;
    box.hidden=movie.hidden=time>=movie.duration;
    if(box.hidden){
      media.textContent='This frame is beyond the local clip.';
      return;
    }
    const next=Math.min((position+.5)/fps,movie.duration-.000001);
    if(Math.abs(movie.currentTime-next)>.0000001)movie.currentTime=next;
    media.textContent='Local clip · '+movie.duration.toFixed(3)+' s';
  };
}
