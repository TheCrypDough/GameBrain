import {within,availability} from './detail-window.mjs';

// Keep the movie and its hit map intact. Apply this inclusive interval
// only when playing, so a creator can widen it again without rendering.
export function actionWindow(hits,span){
  const playable=within(hits,span);
  const stats=availability(playable);
  const length=availability(hits).longest;
  let run=0,best;
  for(let i=0;i<hits.length;i++){
    run=hits[i]?run+1:0;
    if(run&&run===length){best=[i+1-length,i];break;}
  }
  return {playable,best,...stats};
}

// A trial filters the original hit map without replacing it or changing
// the creator's chosen interval. Last stretch may follow a gap.
export function timingTrial(hits,info,mode){
  const last=hits.findLastIndex(Boolean);
  if(last<0)return;
  let first=last;
  while(first>0&&hits[first-1])first--;
  const proposed=[[0,hits.length-1],info.best,[first,last]][mode];
  if(!proposed)return;
  const playable=within(hits,proposed);
  if(playable.every((p,i)=>p===info.playable[i]))return;
  return {span:proposed,playable,count:availability(playable).count};
}

export function printWindow(get,onChange){
  const panel=get('opportunity'),video=get('moment'),slider=get('frame');
  const strip=get('chances'),summary=get('chance-label'),note=get('range-note');
  let hits,fps,url,span,current,info;
  const limits=()=>span??[0,hits.length-1];
  const seconds=n=>Number((n/fps).toFixed(2))+' s';
  function seek(i){
    current=i;
    slider.value=String(i);
    if(video.hasAttribute('src')&&video.readyState>=1)video.currentTime=(i+.2)/fps;
    const status='Frame '+(i+1)+' of '+hits.length+' · '+
      (!hits[i]?'No target':info.playable[i]?'Can act':'Look only');
    get('at-frame').textContent=status;
    slider.setAttribute('aria-valuetext',status);
    const [first,last]=limits();
    get('set-first').disabled=i>last||!hits.slice(i,last+1).some(Boolean);
    get('set-last').disabled=i<first||!hits.slice(first,i+1).some(Boolean);
  }
  function draw(){
    info=actionWindow(hits,span);
    const [first,last]=limits();
    summary.textContent=info.count?seconds(info.count)+' to act':'No active frames';
    const name=first===last?'Frame '+(first+1):'Frames '+(first+1)+'–'+(last+1);
    note.textContent=name+' · '+(info.count?
      info.count+' playable · '+seconds(info.longest)+' uninterrupted':
      'No targets here. Choose the longest stretch or use the whole shot.');
    const ctx=strip.getContext('2d');
    strip.width=hits.length*6;
    for(let i=0;i<hits.length;i++){
      ctx.fillStyle=info.playable[i]?'#9de5cc':hits[i]?'#e7b978':'#62706b';
      // Vary height as well as color. An empty frame has no tap target.
      const h=info.playable[i]?16:hits[i]?9:3;
      ctx.fillRect(i*6,16-h,6,h);
    }
    get('longest').disabled=!info.best;
    get('entire').disabled=!span;
    seek(current);
  }
  let undo;
  function select([a,b],frame=current,remember=false){
    undo=remember?limits():undefined;
    get('undo-time').hidden=!undo;
    span=a===0&&b===hits.length-1?undefined:[a,b];
    current=frame;
    draw();
    onChange();
  }
  function show(){
    if(panel.open&&url&&!video.hasAttribute('src'))video.src=url;
  }
  video.onloadedmetadata=()=>{if(hits&&video.hasAttribute('src'))seek(current);};
  panel.ontoggle=show;
  slider.oninput=()=>seek(Number(slider.value));
  get('set-first').onclick=()=>select([current,limits()[1]]);
  get('set-last').onclick=()=>select([limits()[0],current]);
  get('longest').onclick=()=>select(info.best,info.best[0]);
  get('entire').onclick=()=>select([0,hits.length-1]);
  get('undo-time').onclick=()=>{select(undo,undo[0]);slider.focus();};
  return {
    start(shot,href){
      hits=shot.hits;
      fps=shot.fps;
      url=href;
      slider.max=String(hits.length-1);
      current=limits()[0];
      draw();
      show();
    },
    read(){
      if(info.count)return info.playable;
      panel.open=true;
      get('longest').focus();
    },
    info:()=>info,
    inspect(frame){
      panel.open=true;
      show();
      seek(frame);
      panel.scrollIntoView({block:'start'});
      slider.focus({preventScroll:true});
    },
    trial:mode=>timingTrial(hits,info,mode),
    apply(data){select(data.span,data.span[0],true);},
    draft:()=>span,
    restore(saved){span=saved;},
    reset(clear){
      panel.open=false;
      hits=info=url=null;
      if(clear)span=undo=undefined;
      get('undo-time').hidden=!undo;
      if(video.hasAttribute('src')){
        video.removeAttribute('src');
        video.load();
      }
    }
  };
}
