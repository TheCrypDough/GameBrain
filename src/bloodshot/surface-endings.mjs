import {pictureFrame} from './follow-window.mjs';

// Only explicit, prepared excerpts are copied into the portable movie.
// Opening or canceling the picker leaves the previous ending alone.
export function shotEndings(get,go,rate,invalidate){
  const picker=get('picker'),preview=get('preview'),trim=get('trim'),settings=get('settings');
  const pin=get('pin'),sound=get('audio'),cut=get('cut'),status=get('error');
  const a=get('in'),b=get('out'),choices=['found','missed'];
  const shell=location.pathname.match(/^\/studio\/projects\/[a-f0-9-]{36}\//u)?.[0];
  const endpoint=shell+'content/details/endings';
  const kept={};
  let active,task,options,candidate,source,limit;

  const labelFor=({first,frames,fps,sound})=>'f'+first+'–'+(first+frames-1)+' · '+(frames/fps).toFixed(2)+' s · '+(sound?'With sound':'Silent');
  function cancel(){
    task?.abort();task=null;
    settings.disabled=false;
  }
  function detach(video){
    video.onloadedmetadata=video.ontimeupdate=video.onerror=null;
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  function clearTrim(){
    if(candidate)URL.revokeObjectURL(candidate.url);
    candidate=null;
    get('proof').hidden=true;
    detach(trim);
  }
  function stop(clear){
    cancel();
    clearTrim();
    detach(preview);
    active=source=options=null;
    pin.replaceChildren();
    if(clear)for(const key of choices)release(key);
  }
  function release(key){
    if(kept[key])URL.revokeObjectURL(kept[key].url);
    delete kept[key];
    update(key);
  }
  function update(key){
    const item=kept[key];
    get(key+'-note').textContent=item?item.label:'Text only';
    const add=get(key+'-add');
    add.textContent=item?'Replace':'Add shot';
    add.setAttribute('aria-label',add.textContent+' · '+(key==='found'?'If they answer':'If they pass'));
    get(key+'-remove').hidden=!item;
  }
  function back(){
    const add=get(active+'-add');
    stop(false);
    go(get('writing'),add);
    add.scrollIntoView({block:'nearest'});
  }
  function range(){
    const n=+b.value-Number(a.value)+1;
    const valid=[a,b].every(field=>/^(?:0|[1-9]\d{0,7})$/u.test(field.value))&&n>=2&&n<=rate()*6&&
      (limit===undefined||Number(b.value)<limit);
    cut.disabled=!valid;
    get('duration').textContent=valid?n+' frames · '+(n/rate()).toFixed(2)+' s at '+rate()+' fps':
      'Choose at least two frames and up to six seconds, within the video.';
  }
  function cue(){
    return Math.max(0,Math.min(limit-1,pictureFrame(preview.currentTime,rate())));
  }
  function pick(){
    const item=options[pin.selectedIndex];
    detach(preview);
    limit=undefined;status.textContent='';
    source=item.source;
    a.value='0';b.value=String(rate()*2-1);
    sound.value='silent';preview.muted=true;
    get('from').disabled=get('until').disabled=true;
    get('at').textContent='Checking the video…';
    const previewHere=()=>{
      if(limit!==undefined)get('at').textContent='Playhead f'+cue()+' · Preview f0–'+(limit-1)+' at '+rate()+' fps';
    };
    preview.ontimeupdate=previewHere;
    preview.onloadedmetadata=()=>{
      // The browser only has container duration. A rounded endpoint can
      // hide the last picture. Allow it here and verify against the
      // stream count and edit rate on the host before offering a clip.
      const seconds=preview.duration,near=Math.round(seconds*rate());
      const total=Math.round(seconds*1000)===Math.round(near*1000/rate())?near:pictureFrame(seconds,rate());
      if(!Number.isSafeInteger(total)||total<2){
        get('at').textContent='Check the frame range with Preview ending.';return;
      }
      limit=total;
      if(b.value===String(rate()*2-1)&&a.value==='0')b.value=String(Math.min(total,rate()*2)-1);
      get('from').disabled=get('until').disabled=false;
      previewHere();range();
    };
    preview.onerror=()=>{
      get('at').textContent='The browser could not show this source. Try a short range below.';
      get('from').disabled=get('until').disabled=true;
    };
    preview.src=item.preview;
    range();
  }
  async function open(key){
    active=key;
    go(picker,get('target'));
    settings.hidden=true;
    get('target').textContent=key==='found'?'After the action':'If they let it pass';
    get('caption').textContent=get(key).value;
    const request=task=new AbortController();
    status.textContent='Finding pinned videos…';
    try{
      if(!shell)throw Error();
      const response=await fetch(endpoint,{signal:request.signal,headers:{Accept:'application/json'},redirect:'error'});
      if(!response.ok)throw Error();
      const {choices}=await response.json();
      if(task!==request)return;
      if(!choices.length){status.textContent='Pin a video in the project Library to make an ending.';return;}
      options=choices;
      pin.replaceChildren(...options.map(item=>new Option(item.title+(item.label?' · '+item.label:''),item.source)));
      settings.hidden=false;
      pick();
    }catch{
      if(task===request)status.textContent='Could not open the project videos. Check the connection to Studio.';
    }finally{if(task===request)task=null;}
  }
  for(const key of choices){
    get(key+'-add').onclick=()=>open(key);
    get(key+'-remove').onclick=()=>{
      release(key);
      invalidate();get('hint').textContent='';
      get(key+'-add').focus();
    };
  }
  get('cancel').onclick=back;
  pin.onchange=pick;
  get('from').onclick=()=>{
    preview.pause();
    a.value=String(cue());
    if(+b.value<=+a.value||+b.value>=+a.value+rate()*6)b.value=String(Math.min(limit,+a.value+2*rate())-1);
    range();
  };
  get('until').onclick=()=>{preview.pause();b.value=String(cue());range();};
  a.oninput=b.oninput=range;
  sound.onchange=()=>{preview.muted=sound.value!=='source';};
  cut.onclick=async()=>{
    range();
    if(task||cut.disabled)return;
    const request=task=new AbortController();
    settings.disabled=true;
    preview.pause();
    status.textContent='Preparing this shot on the Studio host…';
    try{
      const response=await fetch(endpoint,{method:'POST',headers:{Accept:'application/json'},redirect:'error',
        body:new URLSearchParams({source,first:a.value,last:b.value,rate:String(rate()),sound:sound.value}),
        signal:request.signal});
      const data=await response.json();
      if(task!==request)return;
      if(!response.ok){status.textContent=data.error||'Check the range and try again.';return;}
      const {movie,sound:audio,first,frames,fps}=data;
      if(first!==+a.value||frames!==+b.value-first+1||fps!==rate()||audio&&sound.value!=='source'||
        typeof movie!=='string'||!/^[a-zA-Z0-9+/]+={0,2}$/u.test(movie))throw Error();
      const info={first,frames,fps,sound:audio},label=labelFor(info);
      const blob=new Blob([Uint8Array.from(atob(movie),ch=>ch.charCodeAt(0))],{type:'video/mp4'});
      candidate={movie,label,blob,info,url:URL.createObjectURL(blob)};
      status.textContent='';
      settings.hidden=true;
      get('proof').hidden=false;
      get('info').textContent=label;
      trim.src=candidate.url;
      trim.muted=false;
      get('use').focus();
      get('film').scrollTop=0;
    }catch{
      if(task===request)status.textContent='Could not prepare this ending. Check the clip and try again.';
    }finally{if(task===request)cancel();}
  };
  get('change').onclick=()=>{
    clearTrim();
    settings.hidden=false;
    a.focus();
  };
  get('use').onclick=()=>{
    if(!candidate)return;
    release(active);
    kept[active]=candidate;
    invalidate();
    candidate=null;
    update(active);
    back();
  };
  function restore(items){
    for(const key of choices){
      if(!items[key])continue;
      const {blob,info,movie}=items[key];
      kept[key]={blob,info,movie,url:URL.createObjectURL(blob),label:labelFor(info)};
      update(key);
    }
  }
  return {stop,shots:()=>({...kept}),restore,content(offline){
    const entries=choices.filter(key=>kept[key]).map(key=>[key,offline?{movie:kept[key].movie}:{url:kept[key].url}]);
    return entries.length?{endings:Object.fromEntries(entries)}:{};
  }};
}
