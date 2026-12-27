import {frameTime} from '../frame-notes/notes.mjs';

// Video playback owns the clock while footage is visible. The separate
// directions player takes over only when the creator switches to it.
export function linkFootage({movie,display,script,find,clock,syncTransfer}){
  const failure=find('[data-film-error]'),toggle=find('[data-toggle-print]');
  const play=find('[data-film-play]'),hint=find('[data-film-hint]');
  const silent=hint.textContent;
  const guide='Use the frame controls to pause on a detail. The shot buttons jump to the first frame.';
  hint.textContent=guide;
  let pending,task;
  function seek(){
    if(pending===undefined||!movie.readyState||movie.error||display.hidden)return;
    movie.currentTime=frameTime({fps:24,duration:movie.duration},pending);
    pending=undefined;
  }
  function setFrame(frame){
    movie.pause();
    pending=frame;
    seek();
    syncTransfer();
  }
  function follow(){
    cancelAnimationFrame(task);
    if(display.hidden||pending!==undefined||movie.seeking||movie.error)return;
    const frame=Math.floor(movie.currentTime*24+.0001);
    if(frame!==clock.frame())clock.seek(frame);
    if(!movie.paused&&!movie.ended)task=requestAnimationFrame(follow);
  }
  movie.addEventListener('loadedmetadata',seek);
  for(const name of ['play','pause','ended','seeked'])movie.addEventListener(name,follow);
  movie.onerror=()=>{failure.hidden=false};
  if(movie.error)failure.hidden=false;
  toggle.onclick=()=>{
    movie.pause();
    clock.stop();
    display.hidden=!display.hidden;
    script.hidden=play.hidden=!display.hidden;
    if(display.hidden){
      cancelAnimationFrame(task);
      clock.seek(pending??(movie.error?clock.frame():Math.floor(movie.currentTime*24+.0001)));
      pending=undefined;
      toggle.textContent='Show movie here';
      hint.textContent=silent;
    }else{
      setFrame(clock.frame());
      toggle.textContent='Show directions here';
      hint.textContent=guide;
    }
    syncTransfer();
  };
  return setFrame;
}
