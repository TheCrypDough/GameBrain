// Two independent decoders let the incoming clip seek while the first
// plays. Use the actual renderer for precise timing and extra audio tracks.
export function screening(find,url){
  const player=find('player'),state=find('state'),pause=find('pause');
  const videos=[...player.querySelectorAll('video')];
  let index,versions,names,chosen,ranges,serial=0,active=0,frame,finished=false;

  function stop(){
    serial++;
    cancelAnimationFrame(frame);
    for(const video of videos){
      video.onended=video.onerror=video.onloadedmetadata=null;
      video.pause();
    }
  }
  function finish(message){
    stop();finished=true;state.textContent=message;pause.disabled=true;
  }
  function roll(){
    const mine=serial,side=active,video=videos[side];
    const advance=()=>{
      if(serial!==mine||active!==side)return;
      cancelAnimationFrame(frame);
      video.pause();
      if(side===1){finish('End of preview');return;}
      active=1;roll();
    };
    video.onended=advance;
    const tick=()=>{
      if(serial!==mine||active!==side||video.paused)return;
      if(video.currentTime>=ranges[side].end){advance();return;}
      frame=requestAnimationFrame(tick);
    };
    for(const v of videos)v.hidden=v!==video;
    state.textContent='Clip '+(index+active+1)+' · Clip sound only';
    pause.textContent='Pause';
    video.play().then(()=>{
      if(serial===mine&&side===active&&!video.paused)tick();
    },err=>{
      if(serial!==mine||side!==active||err.name==='AbortError')return;
      if(err.name==='NotAllowedError'){
        state.textContent='Tap Resume to play this clip.';pause.textContent='Resume';
      }else finish('This browser could not play the clip. Check the source in Library.');
    });
  }
  function start(){
    stop();finished=false;pause.disabled=false;
    const shots=versions[chosen].shots;
    active=0;
    player.querySelector('h2').textContent=names[chosen]+' · '+(index+1)+' → '+(index+2);
    find('other').textContent='Play '+names[1-chosen].toLowerCase();
    ranges=videos.map((v,side)=>{
      const clip=shots[index+side];
      const start=(side?clip.start_ms:Math.max(clip.start_ms,clip.end_ms-2000))/1000;
      const end=(side?Math.min(clip.end_ms,clip.start_ms+2000):clip.end_ms)/1000;
      v.onerror=()=>finish('Cannot play this clip. Check the source in Library.');
      v.onloadedmetadata=()=>{
        if(Number.isFinite(v.duration)&&Math.round(v.duration*1000)<clip.end_ms){
          finish('A clip ends before the requested out point. Adjust it on the timeline.');return;
        }
        v.currentTime=start;
      };
      if(v.getAttribute('src')!==url(clip))v.src=url(clip);
      else if(v.readyState>=1)v.currentTime=start;
      return {end};
    });
    roll();
  }
  pause.onclick=()=>{
    if(finished)return;
    if(pause.textContent==='Resume'){roll();return;}
    cancelAnimationFrame(frame);
    videos[active].pause();pause.textContent='Resume';state.textContent='Paused';
  };
  find('other').onclick=()=>{chosen=1-chosen;start();};
  find('replay').onclick=start;
  find('close').onclick=()=>player.close();
  player.onclose=()=>{
    if(player.open)return;
    stop();
    for(const video of videos){video.removeAttribute('src');video.load();}
  };
  return (n,before,after,edited,labels=['Original','Edit'])=>{
    index=n;names=labels;versions=[before,after];chosen=Number(edited);
    player.showModal();start();
  };
}
