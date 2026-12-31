import {timingDownload} from './timing-download.mjs';
import {cueChoice} from './cue-choice.mjs';
import {pictureFrame} from './follow-window.mjs';
import {cueKinds,findRises,readEnvelope,timingSheet} from './pulse.mjs';

function plot(canvas,levels,rises,marks,at){
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  const scale=(h-14)/Math.max(.001,...levels);
  const step=w/levels.length,x=i=>(i+.5)*step;
  c.clearRect(0,0,w,h);
  c.fillStyle='#38675c';
  for(const f of rises)c.fillRect(x(f)-1,0,2,h);
  c.beginPath();
  c.moveTo(0,h);
  c.lineTo(0,h-scale*levels[0]);
  for(let i=0;i<levels.length;i++)c.lineTo(x(i),h-scale*levels[i]);
  c.lineTo(w,h-scale*levels.at(-1));
  c.lineTo(w,h);
  c.fillStyle='#62cdb2';
  c.fill();
  c.fillStyle='#e9fff8';
  for(const f of marks.keys()){
    c.fillRect(x(f)-2,0,4,h);
    c.fillRect(x(f)-8,0,16,10);
  }
  c.fillStyle='#ffcf75';
  c.fillRect(x(at)-3,0,6,h);
  c.fillRect(x(at)-9,0,18,13);
}

export function cueDesk(get,video,fps,goToFrame,form){
  const choice=cueChoice(get,form,video);
  const map=get('map'),save=get('json'),scrub=get('scrub'),curve=get('curve');
  const kind=get('kind'),message=get('message'),marks=new Map();
  const bundle=timingDownload(get,video,()=>timingSheet(levels,{start,fps},marks));
  const max=24;
  let levels,rises,start,here,url,tick,replay;
  function clear(){
    bundle.load(null);
    choice.clear();
    cancelAnimationFrame(tick);
    replay=null;
    map.hidden=true;
    get('analysis').textContent=message.textContent='';
    if(url)URL.revokeObjectURL(url);
    save.removeAttribute('href');
    url=levels=rises=here=undefined;
    marks.clear();
    get('rises').replaceChildren();
    get('marks').replaceChildren();
  }
  function draw(offset,force=false){
    if(!force&&offset===here)return;
    here=offset;
    const frame='f'+(start+here),time=frame+' · '+((start+here)/fps).toFixed(3)+' s';
    get('time').textContent=time;
    scrub.value=String(here);
    scrub.setAttribute('aria-valuetext','Edit '+time);
    get('earlier').disabled=here===0;
    get('later').disabled=here===levels.length-1;
    get('add').textContent=marks.has(here)?'Update marker':'Mark frame';
    get('remove').hidden=!marks.has(here);
    for(const b of map.querySelectorAll('[data-sample]'))b.setAttribute('aria-pressed',String(+b.dataset.sample===here));
    plot(curve,levels,rises,marks,here);
  }
  function move(offset){
    replay=null;
    video.pause();
    video.currentTime=(offset+.25)/fps;
    draw(offset);
  }
  function sync(){
    cancelAnimationFrame(tick);
    if(!levels)return;
    const offset=Math.min(levels.length-1,Math.max(0,pictureFrame(video.currentTime,fps)));
    if(replay&&(video.ended||offset>=replay.end)){move(replay.from);return;}
    if(video.paused)replay=null;
    draw(offset);
    if(!video.paused)tick=requestAnimationFrame(sync);
  }
  for(const event of ['play','pause','seeked','ended'])video.addEventListener(event,sync);
  function button(i,title){
    const b=document.createElement('button');
    b.type='button';
    b.className='quiet';
    b.dataset.sample=String(i);
    b.textContent=title+'f'+(start+i);
    b.onclick=()=>move(i);
    return b;
  }
  function refresh(){
    if(url)URL.revokeObjectURL(url);
    bundle.clear();
    const sheet=timingSheet(levels,{start,fps},marks);
    save.href=url=URL.createObjectURL(new Blob([JSON.stringify(sheet)],{type:'application/json'}));
    save.download='sound-cues-f'+start+'-f'+(sheet.until-1)+'.json';
    get('marks').replaceChildren(...sheet.cues.map(({offset,kind})=>button(offset,cueKinds[kind]+' · ')));
    draw(here,true);
  }
  get('add').onclick=()=>{
    if(!levels)return;
    if(!marks.has(here)&&marks.size===max){
      message.textContent='Remove a marker to fit another. Up to '+max+' per preview.';
      return;
    }
    marks.set(here,kind.value);
    message.textContent=cueKinds[kind.value]+' marked at f'+(start+here)+'.';
    refresh();
  };
  get('remove').onclick=()=>{
    marks.delete(here);
    message.textContent='Removed marker at f'+(start+here)+'.';
    get('add').focus({preventScroll:true});
    refresh();
  };
  get('move').onclick=()=>{
    replay=null;
    video.pause();
    goToFrame(start+here);
  };
  get('earlier').onclick=()=>move(Math.max(0,here-1));
  get('later').onclick=()=>move(Math.min(levels.length-1,here+1));
  scrub.oninput=()=>move(+scrub.value);
  curve.onclick=e=>{
    const {left,width}=curve.getBoundingClientRect();
    move(Math.min(levels.length-1,Math.max(0,Math.floor((e.clientX-left)*levels.length/width))));
  };
  get('listen').onclick=async()=>{
    const target=here;
    move(Math.max(0,target-Math.round(fps*.5)));
    const attempt=replay={from:target,end:target+Math.ceil(fps*.7)};
    try{await video.play();}
    catch{
      if(replay!==attempt)return;
      move(target);
      message.textContent='Use the player to listen from here.';
    }
  };
  get('action').onclick=()=>{
    replay=null;
    choice.choose(here);
  };
  function load(headers,window,movie,body,restore=[]){
    const header=headers.get('X-GameBrain-Envelope');
    clear();
    start=window.start;
    levels=readEnvelope(header,window.end-start);
    if(!levels){
      get('analysis').textContent=header==='silent'?'This preview has no audio track.':
        'The sound curve is unavailable. You can still play the preview.';
      return;
    }
    bundle.load(movie);
    choice.load(headers.get('X-GameBrain-Action'),{first:start,frames:levels.length,fps},movie,body);
    rises=findRises(levels,fps);
    map.hidden=false;
    scrub.max=String(levels.length-1);
    get('hint').textContent=rises.length?
      'Jump to a sharp rise. Check it by ear before marking a cut, effect or action.':
      'No sharp rise here. Scrub to choose a frame by ear.';
    get('rises').replaceChildren(...rises.map(i=>button(i,'')));
    for(const [i,value] of restore)marks.set(i,value);
    here=0;
    refresh();
  }
  return {load,clear,quiet:choice.quiet,markers:()=>[...marks]};
}
