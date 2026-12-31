import {readEnvelope} from './pulse.mjs';

const names={location:'Original camera sound',voice:'Voice',music:'Music',effects:'Effects',mix:'Recording mix',bed:'Background'};
const db=n=>(n>0?'+':'')+n+' dB';

function meter(headers){
  const data=JSON.parse(headers.get('X-GameBrain-Mix'));
  if(!Array.isArray(data?.groups))return;
  const {groups,levels}=data;
  const lufs=levels?.lufs,peak=levels?.peak;
  const text=!levels?'Meter unavailable on this host':
    (lufs==null?'No loudness reading':lufs.toFixed(1)+' LUFS')+
    (peak==null?' · No peak reading':' · '+peak.toFixed(1)+' dBTP'+(peak>=0?' · Check for distortion':''));
  return {text,groups:groups.filter(key=>Object.hasOwn(names,key))};
}

// A lives with the parent preview. Keep at most one B, one pending
// request and one set of markers. The saved cut is never rewritten.
export function balanceDesk(get,form,video,cues,stop){
  const levels=get('levels'),mixer=get('mixer'),faders=get('faders');
  const original=get('original'),variation=get('variation'),download=get('download');
  const render=get('try-levels'),cancel=get('stop-levels'),status=get('level-status');
  const controls=new Map();
  let a,b,active,request;
  function clear(){
    request?.abort();
    if(b)URL.revokeObjectURL(b.url);
    a=b=active=request=null;
    controls.clear();
    faders.replaceChildren();
    levels.hidden=get('ab').hidden=get('project').hidden=true;
    get('readout').replaceChildren();
    mixer.open=false;
    status.textContent='';
  }
  function changes(){
    return [...controls].filter(([,el])=>el.value!=='0').map(([key,el])=>key+'='+el.value).join(',');
  }
  function update(){
    const value=changes();
    render.disabled=!!request||!value||value===b?.body.get('balance');
    cancel.hidden=!request;
    for(const input of controls.values())input.disabled=!!request;
    get('defaults').disabled=!!request||(!value&&active===a);
    get('project').hidden=!b||active!==b||!!request;
    if(!request)status.textContent=(value||active===b)&&value!==b?.body.get('balance')?'Render B to hear these levels. The current preview stays as it was.':
      b?'Switch between A and B at the same moment. Press Play to listen.':'Adjust one or more tracks to try a second mix.';
  }
  function display(){
    get('ab').hidden=!b;
    original.setAttribute('aria-pressed',String(active===a));
    variation.setAttribute('aria-pressed',String(active===b));
    get('readout').replaceChildren(...[a,b].filter(Boolean).map(item=>{
      const row=document.createElement('p');
      const label=document.createElement('b');
      label.textContent=(item===a?'A':'B')+(active===item?' · Selected':'');
      row.append(label,' · '+item.text);
      if(item.description){
        const detail=document.createElement('span');
        detail.textContent=item.description;
        row.append(detail);
      }
      return row;
    }));
    download.textContent=active===b?'Save mix B preview MP4':'Save preview MP4';
    update();
  }
  function swap(next){
    if(!next||active===next)return;
    const time=video.ended?0:video.currentTime;
    const marks=cues.markers();
    stop();
    video.pause();
    active=next;
    video.src=download.href=next.url;
    video.currentTime=time;
    download.download=next.filename;
    cues.load(next.headers,next.window,next.movie,next.body,marks);
    display();
  }
  function add(key){
    const label=document.createElement('label'),value=document.createElement('output'),input=document.createElement('input');
    input.type='range';input.min='-18';input.max='6';input.step='1';input.value='0';
    input.setAttribute('aria-label',names[key]+' level');
    input.oninput=()=>{
      value.textContent=db(Number(input.value));
      input.setAttribute('aria-valuetext',value.textContent);
      update();
    };
    controls.set(key,input);
    label.append(names[key],value,input);
    faders.append(label);
    input.oninput();
  }
  function load(headers,window,movie,body,url){
    clear();
    download.textContent='Save preview MP4';
    const data=meter(headers);
    if(!data)return;
    active=a={headers,window,movie,body,url,...data,filename:download.download};
    for(const key of data.groups)add(key);
    mixer.hidden=!controls.size;
    levels.hidden=false;
    display();
  }
  original.onclick=()=>swap(a);
  variation.onclick=()=>{
    if(!b)return;
    if(!request&&!changes()){
      for(const pair of b.body.get('balance').split(',')){
        const [key,n]=pair.split('=');
        const slider=controls.get(key);
        slider.value=n;
        slider.oninput();
      }
    }
    swap(b);
  };
  get('defaults').onclick=()=>{
    for(const el of controls.values()){el.value='0';el.oninput();}
    swap(a);
  };
  cancel.onclick=()=>{
    request?.abort();
    request=null;
    update();
    status.textContent='Mix canceled. Your preview is unchanged.';
  };
  render.onclick=async()=>{
    if(!a||request||render.disabled)return;
    const job=request=new AbortController();
    const body=new URLSearchParams(a.body);
    body.set('balance',changes());
    const description=[...controls].filter(([,v])=>v.value!=='0').map(([k,v])=>names[k]+' '+db(+v.value)).join(' · ');
    update();
    status.textContent='Rendering B from the original tracks…';
    try{
      const response=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},body,signal:job.signal,redirect:'error'});
      if(!response.ok)throw Error((await response.json()).error||'Could not render this mix.');
      const headers=response.headers,data=meter(headers);
      const movie=await response.blob();
      if(request!==job)return;
      if(movie.type!=='video/mp4'||!data||data.groups.join()!==a.groups.join()||
        (a.headers.get('X-GameBrain-Envelope')?.startsWith('v1.')&&!readEnvelope(headers.get('X-GameBrain-Envelope'),a.window.end-a.window.start)))
        throw Error('Mix B could not be checked. Try rendering it again.');
      const previous=b;
      b={headers,window:a.window,movie,body,description,...data,filename:a.filename.replace('.mp4','-mix-b.mp4'),
        url:URL.createObjectURL(movie)};
      swap(b);
      if(previous)URL.revokeObjectURL(previous.url);
      request=null;
      update();
      variation.focus({preventScroll:true});
      video.scrollIntoView({block:'nearest'});
    }catch(error){
      if(request!==job)return;
      request=null;
      update();
      status.textContent=error instanceof TypeError||error instanceof SyntaxError?'Open the preview and try rendering B again.':error.message;
    }
  };
  get('save-b').onclick=()=>{
    if(!b||active!==b||get('project').hidden)return;
    const save=document.createElement('form');
    save.method='post';save.action=form.action;save.target='_blank';save.rel='noopener';
    const data=new URLSearchParams(b.body);
    for(const key of ['first','until','cues'])data.delete(key);
    data.set('mixPack','export');
    for(const [name,value] of data){
      const input=document.createElement('input');
      input.type='hidden';input.name=name;input.value=value;save.append(input);
    }
    document.body.append(save);
    save.submit();
    save.remove();
  };
  return {load,clear,selection:()=>active};
}
