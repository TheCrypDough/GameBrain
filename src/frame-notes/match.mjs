import {frameAt,frameTime} from './notes.mjs';
import {trace} from './draw.mjs';

// Each player comes back to its own frame. Drawing belongs to the
// original picture, even when both exports have identical dimensions.
function cue(box,{title,url,clock,frame,marks,join},stopBoth,warn){
  const video=document.createElement('video'),label=document.createElement('strong');
  const stage=document.createElement('div'),picture=document.createElement('div');
  const play=document.createElement('button');
  const point=frameTime(clock,frame);
  stage.className='fn-stage';picture.className='fn-picture';
  label.textContent=title+' · Frame '+frame;
  video.playsInline=true;video.preload='auto';
  video.setAttribute('aria-label',label.textContent);
  play.type='button';play.disabled=true;play.className='quiet';
  const action=join?'Replay join':'Replay cue';
  function button(playing){
    play.textContent=playing?'Stop':action;
    play.setAttribute('aria-label',play.textContent+' · '+title);
    play.setAttribute('aria-pressed',String(playing));
  }
  button(false);
  picture.append(video);stage.append(picture);box.replaceChildren(label,stage,play);
  let pen,resize;
  if(marks?.length){
    pen=document.createElement('canvas');
    pen.setAttribute('aria-hidden','true');pen.hidden=true;
    picture.append(pen);
    resize=new ResizeObserver(()=>{
      if(!pen.clientWidth||!pen.clientHeight)return;
      const w=pen.clientWidth,h=pen.clientHeight,dpi=Math.min(2,devicePixelRatio||1);
      pen.width=Math.round(w*dpi);pen.height=Math.round(h*dpi);
      const ctx=pen.getContext('2d');
      ctx.scale(dpi,dpi);
      for(const mark of marks)trace(ctx,mark,w,h);
    });
    resize.observe(pen);
  }
  let playing=false,closed=false,broken=false,task=0;
  function fail(message){
    if(closed||broken)return;
    broken=true;playing=false;cancelAnimationFrame(task);video.pause();
    play.disabled=true;button(false);if(pen)pen.hidden=true;
    warn(title+' · '+message);
  }
  function settled(){
    if(closed||playing||broken||video.seeking||video.readyState<2)return;
    if(frameAt(clock,video.currentTime)!==frame)return fail('Could not reach this frame. Open the cut separately.');
    play.disabled=false;
    if(pen)pen.hidden=false;
  }
  function home(){
    if(closed||broken)return;
    cancelAnimationFrame(task);playing=false;button(false);video.pause();
    play.disabled=true;video.currentTime=point;
    settled();
  }
  function stop(){if(playing)home();}
  function tick(){
    if(!playing||closed)return;
    if(video.ended||video.currentTime>=point+1)return home();
    task=requestAnimationFrame(tick);
  }
  play.onclick=()=>{
    const wasPlaying=playing;
    stopBoth();
    if(wasPlaying||closed||broken)return;
    playing=true;button(true);if(pen)pen.hidden=true;
    video.currentTime=Math.max(0,point-1);
    video.play().then(tick).catch(e=>{
      if(!closed&&playing&&e.name!=='AbortError'){home();warn('Playback failed. Check the video and sound support on this device.');}
    });
  };
  video.onloadedmetadata=()=>{
    if(video.videoWidth!==clock.width||video.videoHeight!==clock.height||
        !Number.isFinite(video.duration)||Math.abs(video.duration-clock.duration)>.5/clock.fps)
      return fail('The recording does not match the saved size and timing.');
    home();
  };
  video.onerror=()=>fail('Could not open this render. Check the pinned file and browser support.');
  video.onseeked=video.onloadeddata=video.oncanplay=settled;
  video.onended=stop;
  video.onpause=()=>{if(video.paused)stop();};
  video.src=url;
  return {stop,clear(){
    closed=true;cancelAnimationFrame(task);resize?.disconnect();
    video.pause();video.removeAttribute('src');video.load();box.replaceChildren();
  }};
}

export function checkCut(q,info,url,getNote){
  const modal=q('match'),select=q('match-version'),source=q('match-source'),open=q('match-open');
  const original=q('match-original'),other=q('match-other'),error=q('match-error');
  const {pass,path}=info,comment=q('match-note'),review=q('match-review');
  new ResizeObserver(()=>{
    if(comment.scrollHeight>comment.clientHeight)comment.tabIndex=0;
    else comment.removeAttribute('tabindex');
  }).observe(comment);
  let players=[],pending;
  function stop(){for(const player of players)player.stop();}
  function clear(){
    pending?.abort();
    for(const player of players)player.clear();
    players=[];other.replaceChildren();
    open.hidden=true;open.removeAttribute('href');source.textContent=error.textContent='';
    review.hidden=true;review.removeAttribute('href');
  }
  const warn=message=>{error.textContent=message;};
  async function load(){
    clear();
    const note=getNote(),at=pass.notes.indexOf(note);
    if(!modal.open||at<0)return;
    const movie=select.value,request=new AbortController();
    pending=request;
    comment.textContent=note.text;
    source.textContent='Checking both renders…';
    try{
      const res=await fetch(path+'/'+pass.id+'?compare='+movie+'&at='+at,
        {headers:{accept:'application/json'},redirect:'error',signal:request.signal});
      if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Open the saved review again.');
      const match=await res.json();
      if(request.signal.aborted||!modal.open)return;
      if(!res.ok)throw Error(match.error||'Check both pinned renders.');
      const n=match.frame??match.join?.frame,version='v'+match.version;
      source.textContent='Source frame '+match.source+(match.frame===null?
        ' was removed in '+version+'. '+(match.join?'Frames '+match.join.first+'–'+match.join.last+' are out. Compare the join.':
          'The trim leaves no join to replay.'):
        ' in both cuts.'+(match.change?' Check the '+match.change.toLowerCase()+' change.':''));
      players.push(cue(original,{title:'Marked v'+info.source.edit.version,frame:note.frame,
        marks:note.marks,url,
        clock:info.clock},stop,warn));
      if(n===undefined){
        other.textContent='No matching frame in '+version+'.';
        return;
      }
      players.push(cue(other,{title:version+(match.join?' join':''),frame:n,
        join:match.join,clock:match.clock,url:'/studio/library/assets/'+match.asset+'/versions/'+movie+'/preview'},stop,warn));
      open.href=path.slice(0,path.lastIndexOf('/')+1)+movie+'#frame-'+n;
      open.textContent='Open '+version+' →';
      open.setAttribute('aria-label','Open '+version+' at '+(match.join?'the join on ':'')+'frame '+n);
      if(match.reviewEdit){
        review.href=path.split('/content/')[0]+'/content/recordings/'+match.reviewEdit+'?cue='+match.source+'#preference';
        review.hidden=false;
      }
      open.hidden=false;
    }catch(e){
      if(!request.signal.aborted){source.textContent='';warn(e.message||'Reopen the original pass.');}
    }
  }
  q('check-cut').onclick=()=>{
    if(!getNote())return;
    modal.showModal();load();
  };
  select.onchange=load;
  q('match-close').onclick=()=>modal.close();
  modal.onclose=()=>{if(!modal.open)clear();};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  window.addEventListener('pagehide',()=>{if(modal.open)modal.close();clear();});
}
