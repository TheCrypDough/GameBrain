import {followEditor} from './detail-editor.mjs';
import {cueNote} from './observation.mjs';

function blob(encoded,type){
  const bytes=Uint8Array.from(atob(encoded),ch=>ch.charCodeAt(0));
  return new Blob([bytes],{type});
}

function ruler(canvas,result){
  const {bars}=result.audio;
  const {width,height}=canvas,pen=canvas.getContext('2d');
  pen.fillStyle='#111918';
  pen.fillRect(0,0,width,height);
  const per=width/bars.length,exposure=Math.max(1,...bars);
  pen.fillStyle='#96dfc5';
  for(const [i,bar] of bars.entries()){
    const level=Math.max(1,Math.round(bar*(height-12)/exposure));
    pen.fillRect(per*i,Math.round((height-level)/2),per-1,level);
  }
  const at=(result.mark-result.first)/result.frames;
  if(result.audio.observation){
    pen.fillStyle='#fff';
    const tick=result.audio.audioMs*result.fps/1000/result.frames;
    pen.fillRect(Math.round(tick*width)-2,0,6,height*.42);
  }
  pen.fillStyle='#ffc480';
  pen.fillRect(Math.max(0,Math.round(at*width)-2),0,4,height);
}

async function strip(result){
  const {width,height,tiles,mark}=result;
  const bitmap=await createImageBitmap(blob(result.strip,'image/png'));
  const sheet=document.createElement('canvas');
  sheet.width=width*tiles.length;
  sheet.height=height+38;
  const pen=sheet.getContext('2d');
  const nodes=[];
  try{
    if(bitmap.width!==sheet.width||bitmap.height!==height)throw Error('The contact sheet has a different size.');
    for(const [i,frame] of tiles.entries()){
      const x=i*width,selected=frame===mark;
      const card=document.createElement('figure'),label=document.createElement('figcaption');
      const button=document.createElement('button');
      button.type='button';
      button.setAttribute('aria-label','Enlarge frame '+frame+(selected?' (marked)':''));
      button.setAttribute('aria-expanded','false');
      const image=document.createElement('canvas');
      image.width=width;
      image.height=height;
      image.setAttribute('role','img');
      image.setAttribute('aria-label',(selected?'Selected picture at frame ':'Picture at frame ')+frame);
      image.getContext('2d').drawImage(bitmap,x,0,width,height,0,0,width,height);
      label.textContent='f'+frame;
      if(selected)card.className='bq-mark';
      button.append(image);
      card.append(button,label);
      nodes.push(card);
      pen.drawImage(image,x,0);
      pen.fillStyle=selected?'#ffca8c':'#19221e';
      pen.fillRect(x,height,width,38);
      pen.fillStyle=selected?'#151311':'#e6eee9';
      pen.font='600 20px monospace';
      pen.textAlign='center';
      pen.fillText(label.textContent,x+width/2,height+26);
    }
  }finally{bitmap.close();}
  const copy=await new Promise(resolve=>sheet.toBlob(resolve,'image/png'));
  if(!copy)throw Error('The frame strip could not be saved.');
  return {nodes,copy};
}

export function inspection(picker,refresh){
  const panel=picker.querySelector('[data-bq]');
  const exportForm=document.querySelector('[data-watch]')&&document.querySelector('form[data-bs-export]');
  if(!panel||!exportForm)return;
  const follow=followEditor(panel,exportForm);
  const get=key=>panel.querySelector('[data-bq-'+key+']');
  const status=get('status'),run=get('render'),stop=get('stop'),play=get('play');
  const attach=get('attach'),save=get('save');
  let pending,mark,observation,rate;
  const urls=[];
  const local=data=>{
    const url=URL.createObjectURL(data);
    urls.push(url);
    return url;
  };
  function reset(){
    follow.reset();
    pending?.abort();
    pending=null;
    run.disabled=false;
    stop.hidden=true;
    play.pause();
    if(play.hasAttribute('src')){
      play.removeAttribute('src');
      play.load();
    }
    save.removeAttribute('href');
    for(const url of urls.splice(0))URL.revokeObjectURL(url);
    get('tiles').replaceChildren();
    get('large').width=0;
    get('view').hidden=true;
    get('close').onclick=null;
    get('wave').getContext('2d').clearRect(0,0,960,100);
    get('review').hidden=get('opt').hidden=get('audio').hidden=true;
    attach.checked=false;
    observation=undefined;
    status.textContent=get('report').textContent='';
    refresh();
  }
  run.onclick=async()=>{
    if(pending)return;
    reset();
    if(exportForm.querySelector('button').disabled){
      status.textContent='Save your changes first.';
      return;
    }
    const job=pending=new AbortController();
    run.disabled=true;
    stop.hidden=false;
    status.textContent='Rendering and checking the moment on this host…';
    const body=new URLSearchParams(new FormData(exportForm));
    body.delete('captions');
    body.set('mark',String(mark));
    try{
      const response=await fetch(exportForm.action,{method:'POST',headers:{Accept:'application/json'},
        body,signal:job.signal,redirect:'error'});
      const result=await response.json();
      if(pending!==job)return;
      if(!response.ok)throw Error(result.error||'Check the saved sources and local renderer.');
      if(result.mark!==mark||rate!==result.fps||!result.tiles?.includes(mark))throw Error('Refresh the playhead and try again.');
      const {nodes,copy}=await strip(result);
      if(pending!==job)return;
      const {audio,first,frames,tiles}=result;
      const last=first+frames-1;
      const title=get('title');
      get('tiles').replaceChildren(...nodes);
      follow.start(result,nodes[tiles.indexOf(mark)].querySelector('canvas'));
      const buttons=nodes.map(node=>node.querySelector('button'));
      function enlarge(chosen){
        const view=get('view'),canvas=get('large'),close=get('close');
        const open=chosen.getAttribute('aria-expanded')!=='true';
        for(const item of buttons)item.setAttribute('aria-expanded',String(open&&item===chosen));
        view.hidden=!open;
        if(open){
          const source=chosen.querySelector('canvas');
          canvas.width=result.width;
          canvas.height=result.height;
          canvas.getContext('2d').drawImage(source,0,0);
          canvas.setAttribute('aria-label',source.getAttribute('aria-label'));
          close.textContent='Close frame '+tiles[buttons.indexOf(chosen)];
          close.onclick=()=>{enlarge(chosen);chosen.focus()};
          view.scrollIntoView({block:'nearest'});
        }
      }
      for(const item of buttons)item.onclick=()=>enlarge(item);
      title.textContent='Around f'+mark+' · '+rate+' fps';
      save.href=local(copy);
      save.download='frames-'+tiles[0]+'-'+tiles.at(-1)+'.png';
      if(audio){
        ruler(get('wave'),result);
        get('start').textContent='f'+first;
        get('end').textContent='f'+last;
        get('needle').textContent='Mark f'+mark;
        get('volume').textContent=(audio.peak<=-120?'No audible signal detected':'Sample peak '+audio.peak.toFixed(1)+' dBFS')+
          ' · '+(audio.clipped?audio.clipped+' clipped samples':'No clipped samples detected');
        play.src=local(blob(audio.wave,'audio/wav'));
        get('audio').hidden=false;
        observation=audio.observation;
        get('report').textContent=cueNote(observation,mark,rate)||
          'No clear pair of changes near the mark. Listen through the cut and check the picture.';
        get('opt').hidden=!observation;
      }else get('report').textContent='This render has no audio track. Inspect the picture across the mark.';
      get('review').hidden=false;
      status.textContent='';
      if(panel.contains(document.activeElement)||document.activeElement===document.body){
        title.focus({preventScroll:true});
        title.scrollIntoView({block:'nearest'});
      }
    }catch(error){
      if(job===pending){
        reset();
        status.textContent=error.message;
      }
    }finally{
      if(job===pending){
        pending=null;
        run.disabled=false;
        stop.hidden=true;
      }
    }
  };
  stop.onclick=()=>{reset();status.textContent='Inspection canceled.';run.focus();};
  attach.onchange=refresh;
  exportForm.addEventListener('change',reset);
  document.querySelector('[data-ed-bloodshot]')?.addEventListener('toggle',event=>{if(!event.target.open){play.pause();follow.quiet();}});
  picker.addEventListener('toggle',()=>{if(!picker.open){play.pause();follow.quiet();}});
  document.addEventListener('play',event=>{
    if(event.target!==play)play.pause();
    else for(const other of document.querySelectorAll('video,audio'))if(other!==play)other.pause();
  },true);
  window.addEventListener('pagehide',reset);
  return {
    take(values){
      rate=values[1];
      mark=values[0]==='c'?values[5]:values[2];
      panel.hidden=false;
      reset();
    },
    reset,
    active:()=>!!pending||!get('review').hidden,
    suffix:()=>attach.checked&&observation?'-q-'+observation:''
  };
}
