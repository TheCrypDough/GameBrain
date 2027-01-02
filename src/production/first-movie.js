import {viewFrame} from './view-frame.js';
import {printLibrary} from '../bloodshot/print-host.mjs';

// The review tools count frames from zero in the trimmed file. The
// monitor shows frames from one in the original, untrimmed preview.
function keepShot(get,signal,position,pause,editor){
  if(!get('library'))return;
  const library=printLibrary(get,'first',editor);
  const marker=get('mark'),title=get('name'),retain=get('retain'),ref=get('ref');
  get('destination').textContent=editor&&!editor.startsWith(location.pathname.replace(/\/idea$/u,'/'))?
    'Keep this shot with the linked project for this piece.':'Keep this shot in this project.';
  // This field also appears inside the form for starting a production.
  title.onkeydown=event=>{
    if(event.key==='Enter'&&!event.isComposing){event.preventDefault();retain.focus()}
  };
  signal.addEventListener('abort',()=>{marker.onclick=retain.onclick=title.onkeydown=null},{once:true});
  return {
    reset(){marker.onclick=null;ref.textContent='';library.reset(true)},
    ready(blob,fps,from,frames,at){
      let marked;
      function mark(n){
        library.start(blob,[fps,frames,n-from]);
        marked='Review frame '+(n+1)+' · '+(n-from+1)+' of '+frames+' in this clip.';
        ref.textContent=marked;
      }
      mark(at>=from&&at<from+frames?at:from);
      marker.onclick=()=>{
        if(retain.disabled)return;
        pause();
        const n=position();
        if(n>=from&&n<from+frames)mark(n);
        else ref.textContent=marked+' Mark unchanged. Choose a preview frame from '+(from+1)+' to '+(from+frames)+'.';
      };
    }
  };
}

// Use a separate canvas so the editor never has to leave the selected
// frame. These short rehearsals have no media, captions or sound.
export function offerMovie(get,view,picture,signal,position,pause,editor){
  const keeper=keepShot(get,signal,position,pause,editor);
  const box=get('movie'),note=get('movie-note'),bar=get('movie-progress');
  const make=get('movie-make'),cancel=get('movie-stop'),file=get('movie-file');
  const start=get('movie-first'),end=get('movie-last'),full=get('movie-full');
  let first=0,last=view.frames-1,job,url;
  const count=()=>last-first+1;
  function clear(){
    keeper?.reset();
    if(url)URL.revokeObjectURL(url);
    url=undefined;
    file.hidden=true;
    file.removeAttribute('href');
    note.textContent='';
  }
  function running(on){
    start.disabled=end.disabled=full.disabled=make.disabled=on;
    cancel.hidden=bar.hidden=!on;
  }
  function stop(){
    job?.abort();
    job=undefined;
    running(false);
  }
  function limits(){
    clear();
    const length=count();
    get('movie-cut').textContent='Frames '+(first+1)+' – '+(last+1)+' · '+(length/view.fps).toFixed(2)+' s · '+view.fps+' fps';
  }
  function change(earlier){
    pause();
    const at=position();
    if(earlier?last-at<2:at-first<2){
      note.textContent='Trim unchanged. Keep at least three frames or choose Full clip.';
      return;
    }
    if(earlier)first=at;
    else last=at;
    limits();
  }
  start.onclick=()=>change(true);
  end.onclick=()=>change(false);
  full.onclick=()=>{first=0;last=view.frames-1;limits()};
  cancel.onclick=()=>{stop();note.textContent='Stopped. Your trim is still here.';make.focus()};
  signal.addEventListener('abort',()=>{
    stop();
    clear();
    box.hidden=true;
    box.open=false;
    start.onclick=end.onclick=full.onclick=make.onclick=cancel.onclick=null;
  },{once:true});
  make.onclick=async()=>{
    if(job||signal.aborted)return;
    pause();
    clear();
    const render=new AbortController();
    job=render;
    running(true);
    const frames=count(),from=first,at=position();
    bar.max=frames;
    bar.value=0;
    note.textContent='Preparing a silent movie in this browser…';
    try{
      const {encodeRun}=await import('../landscape/replay-writer.mjs');
      render.signal.throwIfAborted();
      const canvas=document.createElement('canvas');
      const copy=await viewFrame(picture,canvas,render.signal,1280);
      render.signal.throwIfAborted();
      if(copy.frames!==view.frames||copy.fps!==view.fps)throw Error();
      copy.draw(from);
      const size=canvas.width+' × '+canvas.height;
      const result=await encodeRun({canvas,signal:render.signal,count:frames,rate:copy.fps,
        draw:i=>copy.draw(from+i),progress:i=>{if(!render.signal.aborted)bar.value=i}});
      render.signal.throwIfAborted();
      if(!result){
        note.textContent='This browser has no supported encoder. Try the offline HTML file.';
        return;
      }
      const {ext,blob}=result;
      url=URL.createObjectURL(blob);
      file.href=url;
      file.download='GameBrain-'+picture.kind+'-'+(from+1)+'-'+(from+frames)+'.'+ext;
      file.textContent='Download '+ext.toUpperCase();
      file.hidden=false;
      keeper?.ready(blob,copy.fps,from,frames,at);
      note.textContent=size+' · '+frames+' frames · '+(blob.size/1048576).toFixed(2)+' MB';
    }catch{
      if(!render.signal.aborted)note.textContent='Could not finish this video. Try a shorter trim or download the HTML file.';
    }finally{if(job===render)stop()}
  };
  running(false);
  limits();
  box.hidden=false;
}
