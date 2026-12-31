import {followEditor} from './detail-editor.mjs';
import {position} from './detail-path.mjs';
import {cuePath,cueTrack,cueWindow} from './cue-track.mjs';

// The film and recording editor share this draft. The picture stays local.
// Reuse the playable detail editor for pins, copy, rehearsal and saving.
export function cueChoice(get,form,video){
  const open=get('action'),host=get('workshop'),options=get('place'),info=get('aim-note');
  const target=get('aim'),make=get('create'),length=get('duration'),cancel=get('undo');
  let source,pick,editor,read,still,x,y,markInEdit;
  function release(){
    if(still){
      still.onloadedmetadata=still.onseeked=still.onerror=null;
      still.removeAttribute('src');
      still.load();
      still=null;
    }
    read?.abort();
    read=null;
    make.textContent='Use this spot';
    target.width=target.height=0;
  }
  function discard(){
    release();
    editor?.reset();
    host.replaceChildren();
    editor=markInEdit=null;
    get('existing').hidden=true;
    get('discard').hidden=true;
  }
  function clear(){
    release();
    source=pick=null;
    open.hidden=options.hidden=get('discard').hidden=true;
    if(editor){
      editor.quiet();
      get('previous').hidden=false;
    }
    get('action-note').textContent='';
  }
  function load(header,range,blob,body){
    if(!header){
      get('action-note').textContent=range.frames<2?'Choose at least two frames for a playable moment.':
        'For a playable moment, use a short preview up to six seconds, 180 frames and 24 MiB.';
      return;
    }
    const receipt=JSON.parse(header);
    source={range,blob,receipt,body};
    open.hidden=false;
    open.textContent=editor?'Open earlier choice at f'+markInEdit:'Make this frame playable';
  }
  const span=()=>cueWindow(source.receipt,source.range,pick,Math.max(1,Math.round(+length.value*source.range.fps)));
  function paint(){
    if(read||!still||still.seeking||still.readyState<2)return;
    const c=target.getContext('2d'),{width,height}=target;
    c.drawImage(still,0,0,width,height);
    const size=Math.min(width,height)/24;
    c.beginPath();
    c.arc(x,y,size,0,Math.PI*2);
    c.lineWidth=size*.32;c.strokeStyle='#171813';c.stroke();
    c.lineWidth=size*.16;c.strokeStyle='#ffda8d';c.stroke();
    const [a,b]=span(),{first}=source.range;
    info.textContent='Choice from f'+(first+a)+' to f'+(first+b)+' · '+(b-a+1)+' frames. Stops at the next picture change or preview end.';
    target.setAttribute('aria-label','Ring at '+Math.round(x/width*100)+'% across, '+Math.round(y/height*100)+'% down. Move with arrow keys.');
    make.disabled=false;
  }
  target.onclick=e=>{
    [x,y]=position(target,e,target.width,target.height);
    paint();
  };
  target.onkeydown=e=>{
    const keys={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(!Object.hasOwn(keys,e.key))return;
    e.preventDefault();
    const [dx,dy]=keys[e.key],step=e.shiftKey?1:Math.max(1,Math.round(target.width/60));
    x=Math.max(0,Math.min(target.width-1,x+step*dx));
    y=Math.max(0,Math.min(target.height-1,y+step*dy));
    paint();
  };
  length.onchange=paint;
  function jump(el){
    el.focus({preventScroll:true});
    el.scrollIntoView({block:'center'});
  }
  function choose(offset){
    if(!source)return;
    video.pause();
    if(editor){
      host.querySelector('[data-dt]').open=true;
      jump(host.querySelector('[data-dt-title]'));
      return;
    }
    if(read)return;
    release();
    pick=offset;
    make.disabled=true;
    options.hidden=false;
    info.textContent='Opening frame…';
    const {width,height}=source.receipt;
    target.width=width;target.height=height;
    x=Math.floor(width/2);y=Math.floor(height/2);
    const frame=still=document.createElement('video');
    frame.muted=frame.playsInline=true;
    frame.preload='auto';
    frame.onerror=()=>{if(frame===still)info.textContent='The movie cannot be opened here. Check the preview.'};
    frame.onloadedmetadata=()=>{if(frame===still)frame.currentTime=(offset+.25)/source.range.fps;};
    frame.onseeked=()=>{if(frame===still)paint();};
    frame.src=video.src;
    jump(target);
  }
  get('back').onclick=()=>{release();options.hidden=true;open.focus();};
  make.onclick=()=>{
    if(!source||read||editor||make.disabled)return;
    const {receipt,range,blob,body}=source;
    const mark=range.first+pick;
    const track=cueTrack(receipt,range,mark),window=span();
    const path=cuePath(range.frames,window,x,y);
    const reader=read=new FileReader();
    make.disabled=true;
    make.textContent='Opening…';
    const done=()=>{
      read=null;
      make.textContent='Use this spot';
      make.disabled=false;
    };
    reader.onerror=()=>{
      if(read!==reader)return;
      done();
      info.textContent='This movie could not be opened. Try a shorter preview.';
    };
    reader.onload=()=>{
      if(read!==reader)return;
      done();
      const fields=new URLSearchParams(body);
      fields.set('cueAt',String(mark));
      host.replaceChildren(get('template').content.cloneNode(true));
      editor=followEditor(host,form);
      editor.fromClip({...track,movie:reader.result.split(',')[1],path,span:window,
        title:'Sound cue at f'+mark,
        copy:{prompt:'Listen for the cue and tap the ring.',found:'You answered in time.',missed:'The moment passes.'}
      },fields);
      release();
      options.hidden=true;
      open.textContent='Open choice at f'+mark;
      markInEdit=mark;
      get('existing').hidden=false;
      get('previous').hidden=true;
      host.querySelector('summary').textContent='Play the cue at f'+mark;
      jump(host.querySelector('[data-dt-title]'));
    };
    reader.readAsDataURL(blob);
  };
  cancel.onclick=()=>{
    get('discard').hidden=false;
    get('stay').focus();
  };
  get('stay').onclick=()=>{get('discard').hidden=true;cancel.focus();};
  get('another-choice').onclick=()=>{
    discard();
    open.hidden=!source;
    open.textContent='Make this frame playable';
    (source?open:get('render')).focus();
  };
  window.addEventListener('pagehide',e=>{if(!e.persisted)discard();});
  return {clear,load,choose,quiet:()=>editor?.quiet()};
}
