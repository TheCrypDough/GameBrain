import {presenterBox} from './labels.mjs';
import { clipAt,clockAt,sourceAt } from './timeline.mjs';

const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
// Media elements can only be attached once. Keep their own playhead,
// volume and mute controls. Route only the chosen input, never the bed.
function inputMonitor(){
  const sources=new Map();
  let context,split,join;
  window.addEventListener('pagehide',event=>{
    if(event.persisted)context?.suspend();
    else context?.close();
  });
  return (node,side)=>{
    if(!side&&!sources.has(node))return;
    context??=new AudioContext();
    if(!sources.has(node))sources.set(node,context.createMediaElementSource(node));
    const source=sources.get(node);
    source.disconnect();
    split?.disconnect();join?.disconnect();
    if(side){
      split=context.createChannelSplitter(2);
      join=context.createChannelMerger(2);
      const channel=side==='left'?0:1;
      source.connect(split);
      split.connect(join,channel,0);
      split.connect(join,channel,1);
      join.connect(context.destination);
    }else source.connect(context.destination);
    return context.resume();
  };
}

export function createMonitor(form,pins,{note,focusWord,duration,moved}){
  const q=s=>form.querySelector(s);
  const tracks=Object.fromEntries([...form.querySelectorAll('[data-media]')].map(node=>[node.dataset.media,node]));
  const {main}=tracks,play=q('[data-play]'),raw=q('[data-raw]'),time=q('[data-time]'),view=q('[data-view]');
  const canvas=q('[data-bar]'),ctx=canvas.getContext('2d'),welcome=q('[data-welcome]');
  const field=k=>form.elements.namedItem(k);
  const fps=()=>Number(field('fps').value);
  let edit,frame=0,timer=null,total=1,started=0;
  const route=inputMonitor();
  let ticket=0;
  function stop(){
    ticket++;
    if(timer!==null)cancelAnimationFrame(timer);
    timer=null;
    for(const node of Object.values(tracks))node.pause();
    play.textContent=raw.checked?'Play source':'Play edit';
  }
  function load(){
    stop();
    for(const [key,node] of Object.entries(tracks)){
      const pin=pins.find(f=>f.id===field(key).value);
      if((node.getAttribute('src')||undefined)===pin?.url)continue;
      if(pin)node.src=pin.url;else node.removeAttribute('src');
      node.load();
      if(key==='main'){
        welcome.hidden=!!pin;
        frame=0;
      }
    }
  }
  function draw(){
    const {width:w,height:h}=canvas;
    ctx.clearRect(0,0,w,h);
    const x=f=>Math.round(f/total*w);
    function line(a,b,color,y=0,height=h){
      ctx.fillStyle=color;
      ctx.fillRect(x(a),y,Math.max(1,x(b)-x(a)),height);
    }
    if(edit){
      line(edit.plan.from,edit.plan.to,'#f3a781');
      for(const c of edit.clips){
        line(c.start,c.end,c.source==='main'?'#9dedd8':'#b2b3ff');
        if(c.source==='pip')line(c.start,c.end,'#9dedd8',h*.65,h*.35);
        if(c.muted)line(c.start,c.end,'#ffdf86',0,h*.4);
        ctx.fillStyle='#16212b';ctx.fillRect(x(c.start),0,2,h);
      }
    }
    ctx.fillStyle='#000';ctx.fillRect(x(frame)-5,0,10,h);
    ctx.fillStyle='#fff';ctx.fillRect(x(frame)-2,0,4,h);
  }
  function sync(key,at,gain,playing){
    const node=tracks[key];
    if(!node.hasAttribute('src'))return;
    const needed=at>=0&&(!Number.isFinite(node.duration)||at<node.duration);
    const target=Math.max(0,at);
    node.muted=!gain||!needed;
    node.volume=clamp(gain/100,0,1);
    if(node.readyState&&Math.abs(node.currentTime-target)>(playing?.08:.005))node.currentTime=target;
    if(playing&&needed&&node.paused)node.play().catch(()=>{
      if(key==='main'&&timer!==null){
        stop();note('Preview is unavailable for this format in your browser. You can still save and render.',true);
      }
    });
    if(!needed||!playing)node.pause();
  }
  function show(at,playing=false){
    frame=clamp(Math.round(at),0,total-1);
    time.value=String(frame);
    const seconds=frame/fps(),plan=edit?.plan,part=edit&&clipAt(edit,frame);
    const original=!part||raw.checked;
    const layer=original?'main':part.source;
    view.dataset.display=layer;
    view.dataset.format=field('format').value;
    const dest=edit?clockAt(edit,frame):null;
    q('[data-clock]').textContent='Source '+frame+'  ·  '+seconds.toFixed(2)+'s';
    q('[data-kept]').textContent=dest!==null?'Edit '+dest+' / '+edit.length:edit?'Outside cut':'';
    const voice=original?100:part.muted?0:plan.micGain;
    sync('main',seconds,original||!plan.mic?voice:0,playing);
    sync('screen',seconds+(plan?.screenOffset??0)/fps(),0,playing&&layer!=='main');
    sync('mic',seconds+(plan?.micOffset??0)/fps(),original?0:voice,playing&&!original);
    sync('bed',seconds+(plan?.bedOffset??0)/fps(),original?0:plan.bedGain,playing&&!original);
    moved(frame,original);
    focusWord(frame,raw.checked);
    draw();
  }
  function seek(n){stop();show(n)}
  function tick(){
    const n=Math.floor((performance.now()-started)*fps()/1000);
    const length=raw.checked?total:edit.length;
    if(n>=length){seek(raw.checked?total-1:sourceAt(edit,length-1));return}
    const next=raw.checked?n:sourceAt(edit,n);
    if(next!==frame)show(next,true);
    timer=requestAnimationFrame(tick);
  }
  async function playHere(){
    if(timer!==null)return stop();
    if(!main.hasAttribute('src')||(!raw.checked&&!edit))return note('Choose a primary recording and check the frame range.',true);
    for(const movie of document.querySelectorAll('.ed-players video'))movie.pause();
    const attempt=++ticket;
    try{
      const input=raw.checked||!edit.plan.mic?main:tracks.mic;
      const resumed=route(input,raw.checked?'':edit.plan.micChannel);
      if(resumed)await resumed;
      if(ticket!==attempt)return;
    }catch{
      if(ticket===attempt)note('This browser could not play the chosen channels. Check a local render instead.',true);
      return;
    }
    let n=raw.checked?frame:clockAt(edit,frame)??edit.clips.find(c=>c.start>=frame)?.dest??0;
    if(n>=(raw.checked?total:edit.length)-1)n=0;
    started=performance.now()-1000*n/fps();
    show(raw.checked?n:sourceAt(edit,n),true);
    play.textContent='Pause';
    timer=requestAnimationFrame(tick);
  }
  play.onclick=playHere;
  time.oninput=()=>seek(Number(time.value));
  raw.onchange=()=>seek(frame);
  canvas.onclick=e=>seek(e.offsetX/canvas.getBoundingClientRect().width*total);
  q('[data-back]').onclick=()=>seek(frame-1);
  q('[data-next]').onclick=()=>seek(frame+1);
  main.onloadedmetadata=()=>duration();
  main.onerror=()=>{if(main.hasAttribute('src'))note('This browser could not open the primary recording. Check it in the Library.',true)};
  for(const node of Object.values(tracks))node.addEventListener('loadeddata',()=>{if(timer===null)show(frame)});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  window.addEventListener('pagehide',stop);
  function size(){
    return Number.isFinite(main.duration)?Math.min(3600*fps(),Math.max(1,Math.floor(main.duration*fps()+.01))):null;
  }
  function update(next){
    stop();
    edit=next;
    total=Math.max(1,size()??edit?.plan.to??(Number(field('to').value)||1));
    time.max=String(total-1);
    show(frame);
  }
  // Use the decoded frame already in this tab for positioning text.
  // The sample never enters the artwork download or the saved plan.
  function sketch(canvas){
    const layer=view.dataset.display;
    const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    function fit(node,x,y,width,height){
      if(node.seeking||node.readyState<2||!node.videoWidth)return false;
      const scale=Math.min(width/node.videoWidth,height/node.videoHeight);
      const a=node.videoWidth*scale,b=node.videoHeight*scale;
      c.fillStyle='#000';c.fillRect(x,y,width,height);
      c.drawImage(node,x+(width-a)/2,y+(height-b)/2,a,b);
      return true;
    }
    if(!fit(layer==='main'?main:tracks.screen,0,0,w,h))return false;
    if(layer!=='pip')return true;
    const inset=presenterBox(view.dataset.format);
    return fit(main,inset.x/2,inset.y/2,inset.width/2,inset.height/2);
  }
  for(const node of [main,tracks.screen])node.addEventListener('seeked',()=>{
    if(timer===null)moved(frame,!edit||!clipAt(edit,frame)||raw.checked);
  });
  return {stop,seek,load,update,size,sketch,get position(){return frame}};
}

// Match the source instant. Do not pretend different cuts always share it.
export function compare(container,before,current,stop){
  if(!before)return;
  const movies=[...container.querySelectorAll('.ed-players video')];
  const edits=[before,current],fps=current.plan.fps;
  const msg=container.querySelector('[data-note]'),loop=container.querySelector('[data-loop]');
  let last=0,anchor=0,begin=0,request=0;
  function pause(){
    for(const movie of movies)movie.pause();
  }
  const pausedFrame=index=>clamp(Math.floor(movies[index].currentTime*fps+.001),0,edits[index].length-1);
  function reset(index){
    const frame=pausedFrame(index);
    begin=frame/fps;
    anchor=sourceAt(edits[index],frame);
  }
  for(const [index,movie] of movies.entries()){
    movie.onplay=()=>{
      if(movie.paused)return;
      stop();
      movies[1-index].pause();
      last=index;
      if(!loop.checked)reset(index);
    };
    movie.onseeked=()=>{if(movie.paused&&movies[1-index].paused){last=index;reset(index)}};
    movie.ontimeupdate=()=>{
      if(loop.checked&&!movie.paused&&movie.currentTime>=begin+3)movie.currentTime=begin;
    };
    movie.onended=()=>{
      if(loop.checked&&last===index){
        movie.currentTime=begin;
        play(index,++request);
      }
    };
  }
  const mark=container.querySelector('[data-cue-here]');
  const cue=container.querySelector('#preference [name=cue]');
  if(cue){
    const range=container.querySelector('#preference [name=window]');
    const ranges=[...range.options].map(o=>o.value.split('-').map(Number));
    const validate=()=>{
      const [from,to]=ranges[range.selectedIndex],value=cue.value,frame=Number(value);
      const valid=/^(0|[1-9][0-9]{0,5})$/u.test(value)&&frame>=from&&frame<to;
      cue.setCustomValidity(!value||valid?'':'Use source frame '+from+(to>from+1?' to '+(to-1):'')+' or leave it blank.');
    };
    range.onchange=cue.oninput=validate;
    validate();
    mark.hidden=false;
    mark.onclick=()=>{
      const movie=movies[last];
      if(movies.some(v=>v.seeking)||movie.readyState<2){
        msg.textContent='Wait for a picture, then mark the frame.';
        return;
      }
      pause();
      const point=sourceAt(edits[last],pausedFrame(last));
      const index=ranges.findIndex(([from,to])=>point>=from&&point<to);
      if(index<0){
        msg.textContent='Source frame '+point+' is unchanged. Choose a changed moment to review.';
        return;
      }
      range.selectedIndex=index;
      cue.value=String(point);
      validate();
      msg.textContent='Source frame '+point+' selected. Choose a preference below.';
    };
  }
  loop.onchange=()=>reset(last);
  function play(index,ticket){
    movies[index].play().catch(error=>{
      // Switching while a seek is loading cancels the old play request.
      if(request===ticket&&last===index&&error.name!=='AbortError')
        msg.textContent+=' Use the player controls to start this version.';
    });
  }
  function switchTo(index){
    const ticket=++request;
    if(!loop.checked)reset(last);
    pause();
    const frame=clockAt(edits[index],anchor);
    if(frame===null){msg.textContent='Source frame '+anchor+' is absent in this version. Choose another moment.';return}
    msg.textContent='Source frame '+anchor+' · Edit frame '+frame;
    last=index;
    begin=frame/fps;
    movies[index].currentTime=begin;
    play(index,ticket);
  }
  const join=container.querySelector('[data-play-join=A]');
  if(join){
    const from=Number(join.dataset.start),to=Number(join.dataset.end);
    const lastCommon=clockAt(before,from-1);
    const start=sourceAt(before,Math.max(0,lastCommon-fps+1));
    for(const [index,button] of [...container.querySelectorAll('[data-play-join]')].entries()){
      button.onclick=()=>{
        const ticket=++request,position=clockAt(edits[index],start);
        pause();stop();
        if(position===null){msg.textContent='This lead-in is absent. Choose a different source frame.';return}
        last=index;anchor=start;begin=position/fps;
        movies[index].currentTime=begin;
        msg.textContent=`${index?'B · Removed':'A · Original'} · Source frames ${from}–${to-1}. Starting on frame ${start}.`;
        play(index,ticket);
      };
    }
  }
  container.querySelector('[data-a]').onclick=()=>switchTo(0);
  container.querySelector('[data-b]').onclick=()=>switchTo(1);
}
