import {gestures,newBeat} from './stage-acting.mjs';

export function actingDesk({el,all,state,change,hear,here,role,release}){
  const actor=el('beat-speaker'),other=el('beat-listener');
  const sliders=all('beat-unit');
  function edit(update,source){
    change(next=>{
      const v=next.plan.sound?.[role()];
      if(!v)return;
      const beat=v.beat??{...newBeat(),offset:Math.min(8,state().clock.frames-v.at-1)};
      const listener=update(beat,v,next);
      if(beat.speaker==='none'&&beat.listener==='none')delete v.beat;
      else{
        v.beat=beat;
        next.frame=v.at+beat.offset+(listener?beat.lag:0);
      }
    },source);
  }
  actor.onchange=()=>edit(b=>{
    b.speaker=actor.value;
    if(b.speaker==='none'){b.offset=Math.min(575,b.offset+b.lag);b.lag=0;}
  });
  other.onchange=()=>edit(b=>{
    if(b.speaker==='none')b.lag=0;
    b.listener=other.value;
    return true;
  });
  el('beat-clear').onclick=()=>edit(b=>{b.speaker=b.listener='none';});
  el('beat-mark').onclick=()=>edit((b,v,next)=>{b.offset=next.frame-v.at;});
  el('beat-watch').onclick=()=>{
    const v=here(),b=v?.beat;
    if(!b)return;
    const peak=v.at+b.offset,room=Math.ceil(b.span/2)+5;
    hear(Math.max(0,peak-room),Math.min(state().clock.frames,peak+room+(b.listener==='none'?0:b.lag)));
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
    const first=b?.speaker??'none',second=b?.listener??'none';
    actor.value=first;
    other.value=second;
    actor.disabled=!!(busy||plan[key].avatar);
    other.disabled=!!(busy||plan[opposite].avatar);
    el('beat-pair').hidden=!partner;
    el('beat-model').hidden=!(plan[key].avatar||partner&&plan[opposite].avatar);
    el('beat-tools').hidden=!b;
    el('beat-name').textContent=b?' · '+[first,second].filter(g=>g!=='none').map(g=>gestures[g]).join(' / '):'';
    if(!b)return;
    const peak=v.at+b.offset,reply=peak+b.lag;
    const visible=n=>n>=0&&n<clock.frames;
    const notes=[];
    if(first!=='none')notes.push(key.toUpperCase()+' · '+gestures[first]+' at f'+(peak+1));
    if(second!=='none')notes.push(opposite.toUpperCase()+' · '+gestures[second]+' at f'+(reply+1));
    const outside=!visible(peak)||second!=='none'&&!visible(reply);
    el('beat-cue').textContent=notes.join(' → ')+(outside?'. Move the accent or shorten the delay to keep both peaks in the cut.':'');
    el('beat-response').hidden=first==='none'||second==='none';
    el('beat-clear').disabled=!!busy;
    el('beat-mark').disabled=!!busy||peak===frame;
    el('beat-watch').textContent=first!=='none'&&second!=='none'?'Watch both':'Watch gesture';
    el('beat-watch').disabled=!!busy||!ready||!(first!=='none'&&visible(peak)||second!=='none'&&visible(reply));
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
