// Studio and the offline movie run the same two paths. The opening owns
// the decision. Skipping an ending can never switch the selected branch.
export function playChoice(host,data,detail){
  const find=k=>host.querySelector('[data-choice-'+k+']');
  const open=find('opening'),stage=find('end'),result=find('result');
  const skip=find('skip'),next=find('continue'),leave=find('leave');
  // A new media element also drops any text tracks from the other ending.
  const movie=find('movie').cloneNode(false);
  find('movie').replaceWith(movie);
  let release,chosen,finished=false;
  let resolve;
  const done=new Promise(ok=>{resolve=ok});
  const halt=()=>{
    movie.onended=movie.onerror=null;
    movie.pause();
    movie.removeAttribute('src');
    movie.load();
  };
  function finish(reason){
    if(finished)return;
    finished=true;
    release?.();
    halt();
    skip.onclick=leave.onclick=next.onclick=null;
    resolve({choice:chosen??null,event:chosen?data[chosen].event:null,reason});
  }
  function decide(key){
    if(finished||chosen)return;
    if(!key){finish('error');return;}
    chosen=key;
    const printed=open.querySelector('[data-press-movie]');
    if(printed)movie.muted=printed.muted;
    release();
    release=null;
    open.hidden=true;
    stage.hidden=false;
    result.textContent=data.copy[key];
    find('label').textContent=key==='found'?'Found':'Passed by';
    const clip=data[key];
    if(!clip.url){
      movie.hidden=skip.hidden=true;
      next.hidden=false;
      next.onclick=()=>finish('ended');
      next.focus({preventScroll:true});
      return;
    }
    movie.hidden=false;
    movie.src=clip.url;
    const captions=clip.captions;
    if(captions?.lines?.length){
      const track=movie.addTextTrack('captions','Captions',captions.language);
      for(const line of captions.lines){
        const text=line.text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
        track.addCue(new VTTCue(line.startMs/1000,line.endMs/1000,text));
      }
      track.mode='showing';
    }
    skip.hidden=false;
    next.hidden=true;
    skip.onclick=()=>finish('skipped');
    next.onclick=()=>finish('ended');
    movie.onerror=()=>finish('error');
    movie.onended=()=>{
      skip.hidden=true;
      next.hidden=false;
      next.focus({preventScroll:true});
    };
    skip.focus({preventScroll:true});
    movie.play().catch(()=>{}); // Native controls remain usable after blocked autoplay.
  }
  leave.onclick=()=>finish('cancelled');
  open.hidden=false;
  stage.hidden=true;
  // Each round owns its media events, including any queued by an earlier close.
  const intro=open.querySelector('[data-dot-movie], [data-press-movie]');
  intro.replaceWith(intro.cloneNode(false));
  release=detail(open,data,data.opening.url,decide);
  return {done,cancel:()=>finish('cancelled')};
}

// A single dialog prevents a stray action from touching the game beneath
// the movie. The caller pauses and resumes its own simulation.
export function screenChoice(dialog,data,play,detail){
  const previous=document.activeElement;
  let current;
  const cancel=()=>current?.cancel();
  const close=()=>{if(!dialog.open)cancel()};
  const key=event=>{
    if(event.key==='Escape'){
      event.preventDefault();
      cancel();
    }
    event.stopPropagation();
  };
  function restore(){
    dialog.removeEventListener('keydown',key);
    dialog.removeEventListener('cancel',cancel);
    dialog.removeEventListener('close',close);
    if(dialog.open)dialog.close();
    if(previous?.isConnected)previous.focus({preventScroll:true});
  }
  try{
    dialog.showModal();
    current=play(dialog,data,detail);
    dialog.addEventListener('keydown',key);
    dialog.addEventListener('cancel',cancel);
    dialog.addEventListener('close',close);
    dialog.querySelector('[data-dot-time], [data-press-time]').focus({preventScroll:true});
    return current.done.finally(restore);
  }catch{
    current?.cancel();
    restore();
    return Promise.resolve({choice:null,event:null,reason:'error'});
  }
}
