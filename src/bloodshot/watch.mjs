import {balanceDesk} from './balance-desk.mjs';
import {lettering} from './lettering-editor.mjs';
import {cueDesk} from './cue-desk.mjs';

// The preview belongs to the saved version and track choice shown next to
// it. No URL outlives a changed range, a different mix or the current tab.
export function watchPreview(panel,{stop,playhead,goToFrame}){
  if(!panel)return;
  const form=document.querySelector('form[data-bs-export]');
  const get=k=>panel.querySelector('[data-watch-'+k+']');
  const first=get('first'),length=get('length'),video=get('video'),download=get('download');
  const fps=Number(panel.dataset.fps),total=Number(panel.dataset.total);
  const cues=cueDesk(get,video,fps,goToFrame,form);
  const balance=balanceDesk(get,form,video,cues,stop);
  const titles=lettering(get('letters'),form);
  let job,url,focus,shown;
  get('type').onclick=()=>write();
  function write(target){
    if(!shown)return;
    const item=balance.selection()??shown;
    if(item.url!==video.src)return;
    stop();video.pause();cues.quiet();
    const mark=target??Math.floor((video.currentTime+.000001)*fps);
    titles.open({clip:item.movie,url:item.url,...item.window,fps,mark,mix:item.url!==shown.url});
  };
  function writeHere(window){
    return focus?.purpose==='titles'&&window&&focus.frame>=window.start&&focus.frame<window.end&&!get('cues').checked;
  }
  function range(){
    const start=first.valueAsNumber;
    const end=Math.min(total,start+Number(length.value)*fps);
    if(!Number.isInteger(start)||start<0||start>=total)return;
    return {start,end};
  }
  function reset(){
    if(shown)titles.close();
    shown=null;
    if(mix)mix.checked=form.elements.audio.checked;
    balance.clear();
    download.textContent='Save preview MP4';
    cues.clear();
    job?.abort();
    job=null;
    video.pause();
    if(url){
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      download.removeAttribute('href');
      url=null;
    }
    get('player').hidden=true;
    get('status').textContent='';
    const window=range();
    const note=get('focus');
    const writing=writeHere(window);
    get('render').textContent=writing?'Render and write':'Render preview';
    note.hidden=!writing&&(!focus||focus.purpose==='titles'||!window||focus.frame<window.start||focus.frame>=window.end||!get('cues').checked);
    if(writing)note.textContent='Open Titles and captions on f'+focus.frame+'. Write a line and replay it. To keep it with the film, choose Subtitle the full cut.';
    else if(!note.hidden)note.textContent='Render to open f'+focus.frame+' from Content Studio. '+
      (focus.purpose==='play'?'Choose Make this frame playable to place the ring.':'Open Balance the mix under the video to compare levels.');
    get('window').textContent=window?
      'Frames '+window.start+'–'+(window.end-1)+' · '+((window.end-window.start)/fps).toFixed(2)+' s · '+fps+' fps':
      'Choose a frame between 0 and '+(total-1)+'.';
    get('render').disabled=!window;
    get('cancel').hidden=true;
  }
  first.oninput=length.onchange=get('cues').onchange=reset;
  const mix=get('mix');
  if(mix)mix.onchange=()=>{
    form.elements.audio.checked=mix.checked;
    form.elements.audio.dispatchEvent(new Event('change',{bubbles:true}));
  };
  form.addEventListener('change',reset);
  panel.addEventListener('position-preview',event=>{
    focus=event.detail;
    length.value='3';
    get('cues').checked=focus.purpose!=='titles';
    first.value=String(Math.max(0,Math.min(total-3*fps,focus.frame-fps)));
    reset();
  });
  get('cancel').onclick=()=>{
    reset();
    get('status').textContent='Preview canceled.';
    get('render').focus();
  };
  get('center').onclick=()=>{
    const span=Number(length.value)*fps;
    first.value=String(Math.max(0,Math.min(total-span,Math.floor(playhead()-span/2))));
    reset();
  };
  get('render').onclick=async()=>{
    const window=range();
    if(job||!window)return;
    if(form.querySelector('button').disabled){
      get('status').textContent='Save your changes first.';
      return;
    }
    stop();
    reset();
    const request=job=new AbortController();
    get('status').textContent='Rendering on the Studio host…';
    get('render').disabled=true;
    get('cancel').hidden=false;
    const body=new URLSearchParams(new FormData(form));
    body.delete('captions');
    if(get('cues').checked)body.set('cues','find');
    body.set('first',String(window.start));
    body.set('until',String(window.end));
    try{
      const response=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},
        signal:request.signal,redirect:'error',body});
      if(!response.ok){
        const result=await response.json();
        throw Error(result.error||'Check your sources and local renderer.');
      }
      if(response.headers.get('content-type')!=='video/mp4')throw Error('The preview is unavailable.');
      const movie=await response.blob();
      if(job!==request)return;
      video.src=download.href=url=URL.createObjectURL(movie);
      shown={movie,url,window};
      download.download='bloodshot-f'+window.start+'-f'+(window.end-1)+'.mp4';
      get('player').hidden=false;
      if(body.has('cues')){
        cues.load(response.headers,window,movie,body);
        balance.load(response.headers,window,movie,body,url);
        if(focus&&!get('focus').hidden){
          const offset=focus.frame-window.start;
          if(!get('map').hidden){
            get('scrub').value=String(offset);
            get('scrub').dispatchEvent(new Event('input'));
          }else video.currentTime=offset/fps;
          if(focus.purpose==='sound'&&!get('levels').hidden)get('mixer').open=true;
        }
      }
      get('status').textContent='Preview ready. Check the join and sound.';
      if(writeHere(window)&&panel.open){
        const offset=focus.frame-window.start;
        video.currentTime=offset/fps;
        write(offset);
        return;
      }
      video.focus({preventScroll:true});
      video.scrollIntoView({block:'nearest'});
    }catch(error){
      if(job===request)get('status').textContent=error.message;
    }finally{
      if(job===request){
        job=null;
        get('render').disabled=false;
        get('cancel').hidden=true;
      }
    }
  };
  video.onerror=()=>{if(url)get('status').textContent='This browser cannot play the preview. Save the MP4 to review it.';};
  video.onplay=()=>{cues.quiet();stop();};
  panel.addEventListener('toggle',()=>{if(!panel.open){video.pause();cues.quiet();}});
  panel.addEventListener('pause-preview',()=>{video.pause();cues.quiet();});
  document.addEventListener('play',event=>{if(event.target!==video)video.pause();},true);
  window.addEventListener('pagehide',reset);
  reset();
  return reset;
}
