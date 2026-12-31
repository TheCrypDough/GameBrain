import {sidecar} from './lettering.mjs';
import {webVtt,subRip} from '../workspace/caption-text.mjs';

function download(blob,name){
  const link=document.createElement('a');
  link.download=name;
  link.href=URL.createObjectURL(blob);
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),4000);
}

export function titleOutput(get,snapshot){
  const status=get('report'),button=get('render'),cancel=get('cancel'),ready=get('ready'),bar=get('progress');
  let job,url,timer;
  function finish(){
    clearTimeout(timer);
    job?.terminate();
    job=null;
    button.disabled=false;
    cancel.hidden=bar.hidden=true;
  }
  function clear(){
    finish();
    if(url)URL.revokeObjectURL(url);
    url=null;
    ready.hidden=true;
    ready.removeAttribute('href');
    status.textContent='';
  }
  cancel.onclick=()=>{clear();status.textContent='Render canceled.';button.focus();};
  button.onclick=()=>{
    clear();
    const data=snapshot();
    if(!data)return;
    const {name,clip,frames,fps,width,height,boxes}=data;
    if(!window.VideoEncoder||!window.VideoDecoder||!window.Worker||!window.OffscreenCanvas){
      status.textContent='Use Studio locally or over HTTPS in Chrome with WebCodecs. You can still save subtitles here.';
      return;
    }
    function fail(text){finish();status.textContent=text;}
    const startClock=()=>{
      clearTimeout(timer);
      timer=setTimeout(()=>fail('The browser stopped rendering. Try a shorter preview.'),60000);
    };
    button.disabled=true;
    cancel.hidden=bar.hidden=false;
    bar.max=frames;bar.value=0;
    status.textContent='Printing text on this device…';
    try{
      const worker=job=new Worker(new URL('./lettering-writer.mjs',import.meta.url),{type:'module'});
      startClock();
      worker.onmessage=({data})=>{
        if(job!==worker)return;
        if(data.error){fail(data.error);return;}
        startClock();
        bar.value=data.count;
        if(!data.buffer){
          if(data.count%24===0||data.count===frames)status.textContent=data.count+' / '+frames+' frames';
          return;
        }
        finish();
        ready.href=url=URL.createObjectURL(new Blob([data.buffer],{type:'video/mp4'}));
        ready.download=name+'.mp4';
        ready.hidden=false;
        status.textContent=frames+' frames · '+(data.sound?'With sound':'Silent')+' · '+(data.buffer.byteLength/1048576).toFixed(2)+' MiB';
        ready.focus();
      };
      worker.onerror=event=>{
        event.preventDefault();
        if(job===worker)fail('Check the local encoder and try again.');
      };
      worker.postMessage({clip,frames,fps,width,height,boxes});
    }catch{fail('This browser could not open the encoder.');}
  };
  for(const [key,convert] of [['srt',subRip],['vtt',webVtt]]){
    get(key).onclick=()=>{
      const data=snapshot();
      if(!data)return;
      const content=convert(sidecar(data.cards,data.fps));
      download(new Blob([content],{type:'text/plain;charset=utf-8'}),data.name+'.'+key);
    };
  }
  return {clear};
}
