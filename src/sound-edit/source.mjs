import {hz,maxTime} from './mix.mjs';
import {maxAudio} from './file.mjs';
import {get} from './view.mjs';

export async function loadAudio(file){
  if(!file.size||file.size>maxAudio)throw new Error('Use an audio file up to 12 MiB.');
  const url=URL.createObjectURL(file);
  try{
    const length=await new Promise(resolve=>{
      const tag=document.createElement('audio');
      const done=value=>{
        clearTimeout(timer);tag.onerror=tag.onloadedmetadata=null;
        tag.removeAttribute('src');tag.load();resolve(value);
      };
      const timer=setTimeout(()=>done(NaN),10000);
      tag.preload='metadata';tag.onloadedmetadata=()=>done(tag.duration);
      tag.onerror=()=>done(NaN);tag.src=url;
    });
    if(!(length>0&&length<=maxTime+.1))throw new Error('Choose a sound up to 30 seconds in a format this browser can read.');
    const ctx=new OfflineAudioContext(2,1,hz);
    const buffer=await ctx.decodeAudioData(await file.arrayBuffer());
    if(buffer.length>maxTime*hz||buffer.numberOfChannels>2)throw new Error('Use up to 30 seconds of mono or stereo sound.');
    return buffer;
  }finally{URL.revokeObjectURL(url);}
}
export async function loadPin(path){
  const res=await fetch(path,{redirect:'error'});
  if(!res.ok||!['audio/mpeg','audio/wav'].includes(res.headers.get('content-type')?.split(';')[0])||
    !(Number(res.headers.get('content-length'))<=maxAudio))throw new Error('Check this Library sound. Keep it under 12 MiB.');
  return loadAudio(await res.blob());
}
export function guide(transport,adjust,tell){
  const select=get('video'),movie=get('picture'),local=get('video-file');
  let object;
  function choose(url){
    transport.stop();
    if(object){URL.revokeObjectURL(object);object=null;}
    movie.onloadedmetadata=movie.onerror=null;movie.removeAttribute('src');movie.load();movie.hidden=true;
    get('meter').hidden=false;get('film-info').textContent='';
    const prior=select.querySelector('[data-local]');if(prior)prior.remove();
    if(!url){transport.refresh();adjust(null);return;}
    if(typeof url!=='string'){
      const choice=new Option('Local movie','local',true,true);choice.dataset.local='';select.add(choice);
      object=URL.createObjectURL(url);url=object;
    }
    movie.onloadedmetadata=()=>{
      movie.hidden=false;get('meter').hidden=true;adjust(movie.duration);
      get('film-info').textContent='Picture · '+movie.duration.toFixed(2)+' s. '+(object?'A local movie stays on this device.':'Original sound muted.');
      transport.refresh();
    };
    movie.onerror=()=>{
      choose(null);select.value='';tell('Could not open the guide movie. Try MP4 or WebM.');
    };
    movie.src=url;
  }
  select.onchange=()=>choose(select.value);
  local.onchange=()=>{
    const file=local.files[0];local.value='';if(!file)return;
    select.value='';choose(file);
  };
  get('local-video').onclick=()=>local.click();
  if(select.value)choose(select.value);
  window.addEventListener('pagehide',event=>{if(object&&!event.persisted)URL.revokeObjectURL(object);});
  return ()=>{select.value='';choose(null);};
}
