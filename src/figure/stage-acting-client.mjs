import {newBeat,performing,actingLabel} from './stage-acting.mjs';

export function actingDesk({el,all,state,change,hear,here,role,release}){
  const actor=el('beat-speaker'),other=el('beat-listener');
  const speakerFace=el('beat-speaker-face'),listenerFace=el('beat-listener-face');
  const sliders=all('beat-unit');
  function edit(update,source){
    change(next=>{
      const v=next.plan.sound?.[role()];
      if(!v)return;
      const beat=v.beat??{...newBeat(),offset:Math.min(8,state().clock.frames-v.at-1)};
      const listener=update(beat,v,next);
      if(!performing(beat,'speaker')&&!performing(beat,'listener'))delete v.beat;
      else{
        if(!performing(beat,'speaker')){
          beat.offset=Math.min(575,beat.offset+beat.lag);
          beat.lag=0;
        }
        v.beat=beat;
        next.frame=v.at+beat.offset+(listener?beat.lag:0);
      }
    },source);
  }
  actor.onchange=()=>edit(b=>{b.speaker=actor.value;});
  other.onchange=()=>edit(b=>{
    if(!performing(b,'speaker'))b.lag=0;
    b.listener=other.value;
    return true;
  });
  for(const [key,control] of [['speakerFace',speakerFace],['listenerFace',listenerFace]]){
    control.onchange=()=>edit(b=>{
      if(control.value)b[key]=control.value;
      else delete b[key];
      if(!performing(b,'speaker')&&key==='listenerFace')b.lag=0;
      return key==='listenerFace';
    });
  }
  el('beat-clear').onclick=()=>edit(b=>{
    b.speaker=b.listener='none';
    delete b.speakerFace;delete b.listenerFace;
  });
  el('beat-mark').onclick=()=>edit((b,v,next)=>{b.offset=next.frame-v.at;});
  el('beat-watch').onclick=()=>{
    const v=here(),b=v?.beat;
    if(!b)return;
    const peak=v.at+b.offset,room=Math.ceil(b.span/2)+5;
    hear(Math.max(0,peak-room),Math.min(state().clock.frames,peak+room+(performing(b,'listener')?b.lag:0)));
  };
  for(const control of sliders){
    const key=control.dataset.fsBeatUnit;
    control.oninput=()=>edit((b,v)=>{
      b[key]=control.valueAsNumber-(key==='offset'?v.at:0);
      return key==='lag';
    },control);
    control.onchange=release;
  }
  return function sync(v,ready){
    const {plan,partner,busy,frame,clock}=state();
    const key=role()[0],opposite=key==='a'?'b':'a';
    const b=v.beat;
    const first=b&&actingLabel(b,'speaker'),second=b&&actingLabel(b,'listener');
    actor.value=b?.speaker??'none';
    speakerFace.value=b?.speakerFace??'';
    other.value=b?.listener??'none';
    listenerFace.value=b?.listenerFace??'';
    speakerFace.disabled=actor.disabled=!!(busy||plan[key].avatar);
    listenerFace.disabled=other.disabled=!!(busy||plan[opposite].avatar);
    el('beat-pair').hidden=!partner;
    el('beat-model').hidden=!(plan[key].avatar||partner&&plan[opposite].avatar);
    el('beat-tools').hidden=!b;
    el('beat-name').textContent=b?' · '+[first,second].filter(Boolean).join(' / '):'';
    if(!b)return;
    const peak=v.at+b.offset,reply=peak+b.lag;
    const visible=n=>n>=0&&n<clock.frames;
    const notes=[];
    if(first)notes.push(key.toUpperCase()+' · '+first+' at f'+(peak+1));
    if(second)notes.push(opposite.toUpperCase()+' · '+second+' at f'+(reply+1));
    const outside=first&&!visible(peak)||second&&!visible(reply);
    el('beat-cue').textContent=notes.join(' → ')+(outside?'. Move the accent or shorten the delay to keep both peaks in the cut.':'');
    el('beat-response').hidden=!first||!second;
    el('beat-clear').disabled=!!busy;
    el('beat-mark').disabled=!!busy||peak===frame;
    el('beat-watch').textContent=first&&second?'Watch both':'Watch reaction';
    el('beat-watch').disabled=!!busy||!ready||!(first&&visible(peak)||second&&visible(reply));
    for(const control of sliders){
      const k=control.dataset.fsBeatUnit;
      if(k==='offset')control.max=clock.frames-1;
      control.value=k==='offset'?peak:b[k];
      control.disabled=!!busy;
      const text=k==='offset'?String(peak+1):b[k]+(k==='power'?'%':'f');
      control.setAttribute('aria-valuetext',text);
      el('beat-read="'+k+'"').textContent=text;
    }
  };
}
