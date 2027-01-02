import {fieldTrip} from './trip.mjs';
import {printLibrary} from '../bloodshot/print-host.mjs';
import {replayRate} from './ride-reel.mjs';

// Leave the movie writer and its dependencies out of downloaded games.
export function studioTrip(root,recording){
  return fieldTrip(root,recording,mountTrim);
}

function mountTrim({get,screen,current,preview,stop,draw,restore,download}){
  const panel=get('film'),controls=get('timeline'),progress=get('progress'),status=get('status');
  const start=get('in'),end=get('out'),reset=get('whole'),play=get('watch'),print=get('print'),cancel=get('cancel');
  const library=printLibrary(get,'replay');
  let frames=0,first=0,last=0,active=null;
  function update(){
    stop();
    const count=last-first+1;
    const short=count<3;
    const caption=first>last?'The start is past the end.':(first+1)+' – '+(last+1)+' · '+(count/replayRate).toFixed(2)+' s';
    get('range').textContent=caption;
    status.textContent=short?'Set a range of at least three frames.':'';
    play.disabled=print.disabled=short;
  }
  function busy(value){
    controls.inert=value;
    panel.inert=value;
    progress.hidden=!value;
    if(value)cancel.focus({preventScroll:true});
  }
  function open(length){
    panel.hidden=false;
    panel.open=false;
    frames=length;
    whole();
  }
  function whole(){
    first=0;
    last=frames-1;
    update();
  }
  function close(){
    library.reset(true);
    active?.abort();
    active=null;
    busy(false);
    panel.hidden=true;
    frames=0;
  }
  start.onclick=()=>{first=current();update();};
  end.onclick=()=>{last=current();update();};
  reset.onclick=whole;
  play.onclick=()=>preview(first,last);
  cancel.onclick=()=>active?.abort();
  print.onclick=async()=>{
    if(active||!frames||last-first<2)return;
    stop();
    const reference=current()>=first&&current()<=last?current()-first:0;
    const job=new AbortController();
    active=job;
    const {signal}=job,count=last-first+1;
    const filename='run-'+(get('edit').checked?'edit':get('angle').value)+'-'+(first+1)+'-'+(last+1);
    status.textContent='Preparing the local encoder…';
    library.reset(false);
    busy(true);
    try{
      const {encodeRun}=await import('./replay-writer.mjs');
      signal.throwIfAborted();
      const video=await encodeRun({canvas:screen,count,signal,draw:i=>draw(first+i),
        progress:n=>{if(!signal.aborted)status.textContent='Rendering '+n+' / '+count;}});
      signal.throwIfAborted();
      if(!video){
        status.textContent='No supported video encoder here. Try Studio on the host in Chrome or save a PNG.';
        return;
      }
      const name=filename+'.'+video.ext;
      download(video.blob,name);
      get('receipt').textContent='Last export · '+name+' · review frame '+(reference+1)+' of '+count;
      library.start(video.blob,[replayRate,count,reference]);
      status.textContent='Download requested · '+name+' · '+count+' frames at 24 fps';
    }catch{
      if(active===job)status.textContent=signal.aborted?'Export canceled.':'Could not render here. Try a shorter range or save a PNG.';
    }finally{
      if(active===job){
        active=null;
        busy(false);
        restore();
        print.focus({preventScroll:true});
      }
    }
  };
  function dispose(){
    close();
    start.onclick=end.onclick=reset.onclick=play.onclick=cancel.onclick=print.onclick=null;
  }
  return {open,close,dispose};
}
