import {requestId} from '../studio-request.mjs';

export function compareCut(desk,buttons,rows,stop){
  const panel=desk.querySelector('[data-br-desk]');
  const ui=k=>panel.querySelector('[data-br-'+k+']');
  const {url,stamp}=panel.dataset;
  const file=ui('file'),seek=ui('seek'),change=ui('change'),review=ui('review');
  const screens=[...panel.querySelectorAll('[data-br-screen]')];
  const info=[...panel.querySelectorAll('[data-br-info]')];
  let input,current;
  function busy(value){
    for(const key of ['file','title','save'])ui(key).disabled=value;
    ui('tracks').disabled=value||!!current?.warning;
  }
  function frame(){
    const n=Number(seek.value);
    ui('frame').textContent='Cut frame '+n+' · '+current.rate+' fps';
    ui('earlier').disabled=n===0;
    ui('later').disabled=n===Number(seek.max);
    for(const [i,video] of screens.entries()){
      const row=current.timelines[i].find(c=>c.at<=n&&n<c.at+c.duration);
      video.onloadedmetadata=null;
      video.onerror=null;
      if(!row){
        info[i].textContent='Cut has ended';
        video.hidden=true;
        continue;
      }
      const src=buttons[row.position].dataset.bsPath;
      const s=row.in+n-row.at;
      video.hidden=false;
      info[i].textContent='Shot '+(row.position+1)+' · Source f'+s;
      video.onerror=()=>{info[i].textContent+=' · Preview unavailable';};
      function jump(){video.currentTime=s/current.rate;}
      if(video.getAttribute('src')!==src||video.error){
        video.onloadedmetadata=jump;
        video.src=src;
        video.load();
      }else if(video.readyState>=1)jump();
      else video.onloadedmetadata=jump;
    }
  }
  function focus(){
    const {before:a,after:b}=current.changes[Number(change.value)];
    ui('difference').textContent='Cut f'+a.at+' → f'+b.at+' · Source f'+a.in+' → f'+b.in+
      ' · '+a.duration+' → '+b.duration+' frames';
    const first=a.at===b.at&&a.in===b.in?Math.min(a.at+a.duration,b.at+b.duration):Math.min(a.at,b.at);
    seek.value=String(first);
    frame();
  }
  seek.oninput=frame;
  ui('earlier').onclick=()=>{seek.stepDown();frame();};
  ui('later').onclick=()=>{seek.stepUp();frame();};
  change.onchange=focus;
  function display(){
    const {changes,timelines,rate,frames,warning,tracks}=current;
    const last=timelines[0].at(-1);
    const old=last.at+last.duration;
    ui('stats').textContent=old+' → '+frames+' frames · '+rate+' fps';
    seek.max=String(Math.max(old,frames)-1);
    change.replaceChildren(...changes.map((c,i)=>new Option('Shot '+(c.position+1)+(c.position===c.to?'':' → '+(c.to+1))+
      ' · '+rows[c.position].querySelector('strong').textContent,String(i))));
    ui('warning').textContent=warning?warning+' The copy can keep only the clips and their original sound.':'';
    ui('options').hidden=!tracks||!!warning;
    ui('tracks').checked=false;
    ui('failure').textContent='';
    ui('status').textContent=changes.length+(changes.length===1?' shot differs.':' shots differ.');
    review.hidden=false;
    focus();
    ui('heading').focus();
  }
  async function submit(mode,params){
    const response=await fetch(url+'?return='+mode,{method:'POST',headers:{Accept:'application/json'},redirect:'error',
      body:new URLSearchParams({stamp,project:input.project,...params})});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Check the project and the source cut.');
    return result;
  }
  file.onchange=async()=>{
    if(file.disabled)return;
    stop();
    review.hidden=true;
    input=current=null;
    ui('status').textContent='';
    const selected=file.files[0];
    if(!selected)return;
    busy(true);
    try{
      if(!/\.json$/iu.test(selected.name)||selected.size>65536)
        throw Error('Choose an edited project JSON file up to 64 KiB.');
      ui('status').textContent='Checking shot identities, trims and original media…';
      const project=await selected.text();
      let doc;
      try{doc=JSON.parse(project);}catch{ /* reported below */ }
      if(doc?.version!==1||!Array.isArray(doc.clips)||!doc.markers)
        throw Error('Choose the edited cut.json from a fresh Studio export.');
      input={project,request:requestId()};
      current=await submit('preview',{});
      display();
    }catch(error){
      ui('status').textContent=error.message;
      file.value='';
    }finally{busy(false);}
  };
  ui('form').onsubmit=async e=>{
    e.preventDefault();
    if(!input||!current||file.disabled)return;
    const params={request:input.request,title:ui('title').value,tracks:ui('tracks').checked?'keep':'omit',review:current.review};
    busy(true);
    ui('failure').textContent='Checking the source again…';
    try{
      const {id}=await submit('save',params);
      if(!/^[0-9a-f-]{36}$/u.test(id))throw Error('Check saved cuts before trying again.');
      location.assign(url.slice(0,url.lastIndexOf('/',url.lastIndexOf('/')-1)+1)+id+'#timeline');
    }catch(error){
      ui('failure').textContent=error.message;
      busy(false);
    }
  };
  if(location.hash==='#compare')panel.open=true;
}
