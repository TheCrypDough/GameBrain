import {hz,samples,limit,minutes,interval,notes} from './mix.mjs';
import {get,root,mapView} from './view.mjs';

export function playback(state,listen,tell){
  const picture=get('picture'),time=get('time'),play=get('play');
  let ctx,source,volume,frame=0,job,started=0,offset=0,version=0;
  let cues=[],shown=-1;
  function setCue(now,active){
    const {scene,sources,selected,side}=state();
    frame=limit(Math.floor(now*scene.fps+1e-7),0,scene.frames-1);
    if(active&&frame===shown)return;
    shown=frame;
    const current=samples(frame,scene.fps);
    time.max=String(scene.frames-1);time.value=String(frame);
    get('now').textContent='Frame '+frame+' · '+minutes(frame/scene.fps);
    root.style.setProperty('--cursor',(frame/scene.frames*100)+'%');
    const visible=cues.filter(row=>row.at<=current&&row.end>current);
    const label=get('caption-view');
    label.hidden=!visible.length;
    label.textContent=visible.map(row=>row.text).join('\n');
    const t=scene.tracks[selected];
    if(t?.spatial){
      const range=interval(scene,selected,sources[selected]);
      mapView(t,side,(current-range.at)/range.length);
    }
    if(!picture.hidden&&Number.isFinite(picture.duration)){
      const target=Math.min(picture.duration,now);
      if(!active||Math.abs(picture.currentTime-target)>.09)picture.currentTime=target;
    }
  }
  function refresh(){
    const {scene,selected,sources}=state();
    cues=notes(scene,sources,get('solo').checked?selected:-1);
    shown=-1;setCue(frame/scene.fps,false);
    play.disabled=!scene.tracks.length&&picture.hidden;
  }
  function stop(){
    version++;cancelAnimationFrame(job);
    if(source){
      source.onended=null;
      try{source.stop()}catch{}
      source.disconnect();source=null;
    }
    if(volume){volume.disconnect();volume=null;}
    picture.pause();play.textContent='Play';
  }
  function seek(n){
    stop();
    const {scene}=state();
    setCue(limit(n,0,scene.frames-1)/scene.fps,false);
  }
  async function start(repeat=false){
    stop();
    const token=version;
    try{
      const {scene,selected}=state();
      ctx??=new AudioContext({sampleRate:hz});
      await ctx.resume();
      if(token!==version)return;
      let buffer;
      if(scene.tracks.length){
        const {L,R}=listen({mono:get('mono').checked,solo:get('solo').checked?selected:-1});
        buffer=ctx.createBuffer(2,L.length,hz);
        buffer.copyToChannel(L,0);buffer.copyToChannel(R,1);
      }
      offset=repeat||frame>=scene.frames-1?0:frame/scene.fps;
      setCue(offset,false);
      if(!picture.hidden){
        picture.muted=true;
        if(offset<picture.duration)await picture.play();
      }
      if(token!==version)return;
      started=ctx.currentTime;
      if(buffer){
        volume=ctx.createGain();volume.gain.value=get('silent').checked?0:1;
        source=ctx.createBufferSource();source.buffer=buffer;
        source.connect(volume);volume.connect(ctx.destination);
        source.start(started,offset);
      }
      play.textContent='Pause';
      const tick=()=>{
        if(token!==version)return;
        const now=offset+ctx.currentTime-started;
        if(now>=samples(scene.frames,scene.fps)/hz){
          seek(scene.frames-1);
          if(get('repeat').checked)void start(true);
          return;
        }
        setCue(now,true);job=requestAnimationFrame(tick);
      };
      tick();
    }catch(error){
      if(token===version){stop();tell(error.message);}
    }
  }
  play.onclick=()=>{if(play.textContent==='Pause')stop();else void start();};
  time.oninput=()=>seek(time.valueAsNumber);
  get('home').onclick=()=>seek(0);
  get('prev').onclick=()=>seek(frame-1);get('next').onclick=()=>seek(frame+1);
  get('silent').onchange=()=>{if(volume)volume.gain.setTargetAtTime(get('silent').checked?0:1,ctx.currentTime,.005);};
  for(const control of ['solo','mono'])get(control).onchange=()=>{stop();refresh();};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  window.addEventListener('pagehide',stop);
  window.addEventListener('keydown',event=>{
    if(event.code==='Space'&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.repeat&&
      event.target===document.body&&!document.querySelector('dialog[open]')){
      event.preventDefault();play.click();
    }
  });
  return {stop,seek,refresh,position:()=>frame};
}
