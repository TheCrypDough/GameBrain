import {recordingBooth} from './stage-recorder.mjs';
import {listener} from './stage-listen.mjs';
import {voiceFor,detach,sourceFrame,lengthOf,shapeAt,markLimit,placeKey} from './stage-voice.mjs';

function waveform(canvas,clock,sound,slot,sources){
  const c=canvas.getContext('2d'),w=canvas.width/clock.frames;
  c.fillStyle='#111b1a';c.fillRect(0,0,canvas.width,canvas.height);
  c.font='bold 25px sans-serif';
  for(const side of ['a','b']){
    const v=sound[side],take=sources.get(v?.version);
    if(!take)continue;
    const y=side==='a'?23:69;
    c.fillStyle=side===slot?'#28423b':'#20302c';
    c.fillRect(v.at*w,y-22,w*lengthOf(v,take),44);
    c.fillStyle=side==='a'?'#83e9bf':'#fdc884';
    for(let i=0;i<Math.min(lengthOf(v,take),clock.frames-v.at);i++){
      const h=Math.max(1,20*Math.sqrt(take.peaks[v.trim+i]));
      c.fillRect((v.at+i)*w,y-h,Math.max(1,w-1),2*h);
    }
    c.fillStyle='#fff';
    for(const [at] of v.keys){
      if(at<v.trim||at>=v.trim+lengthOf(v,take))continue;
      c.fillRect((at-v.trim+v.at-v.advance)*w,y-21,Math.max(w,4),6);
    }
    c.fillStyle='#0e1413';c.fillRect(0,y-16,26,32);
    c.fillStyle=side==='a'?'#a7f8da':'#ffdcac';
    c.fillText(side.toUpperCase(),4,y+9);
  }
  c.fillStyle='#ffffff63';
  for(const shot of clock.shots)c.fillRect(shot.start*w,0,2,92);
}

export function voiceDesk({url,base,el,all,state,seek,tab,change,refresh,hear,release,pause}){
  const player=listener(url,refresh);
  let side='a',before,after,previous,previousSide;
  const here=()=>state().plan.sound?.[side];
  const record=()=>player.sources.get(here()?.version);
  const edit=(f,control)=>change(({plan})=>{if(plan.sound?.[side])f(plan.sound[side]);},control);
  const units={at:'',trim:'',length:'',volume:'%',advance:'',amount:'%'};
  function sync(){
    const {plan,partner,clock,frame,lead,busy}=state(),{sound}=plan;
    if(!partner)side='a';
    const mixed=player.needed(sound,clock.frames,plan.balance,plan.cues);
    const v=sound?.[side],take=record();
    const problem=player.message();
    el('lines').hidden=!sound&&!plan.cues;el('wave').hidden=!mixed||!sound;
    el('retry-line').hidden=!problem||problem.includes('Opening');
    if(mixed&&sound){
      if(previous!==mixed||previousSide!==side)waveform(el('peaks'),clock,sound,side,player.sources);
      previous=mixed;previousSide=side;
      el('listen').max=clock.frames;el('listen').value=frame+1;
      el('listen').setAttribute('aria-valuetext','Frame '+(frame+1));
    }else previous=null;
    const off=Object.keys(sound??{}).filter(k=>sound[k].at>=clock.frames).join(' + ').toUpperCase();
    el('line-status').textContent=problem||(off?off+' starts past the end. Move the line earlier.':
      (plan.cues?plan.cues.length+(plan.cues.length===1?' cue':' cues')+(sound?' · ':''):'')+
      Object.keys(sound??{}).map(k=>k.toUpperCase()+' · f'+(sound[k].at+1)).join('    ')+
      (mixed?.gain<1?' · Overlap balanced':''));
    for(const b of all('speaker')){
      const key=b.dataset.fsSpeaker,who=key==='a'?lead:partner;
      b.textContent=key.toUpperCase()+' · '+(who?.data.name||'Cast partner');
      b.setAttribute('aria-pressed',String(key===side));
    }
    const pick=el('line');
    pick.value=v?.version??'';
    el('line-settings').hidden=!v;
    el('empty-line').hidden=!!v;
    el('listen').disabled=pick.disabled=!!busy;
    if(!v)return;
    el('two-voices').hidden=!(sound.a&&sound.b);
    el('focus-line').value=plan.balance??'even';
    el('hear').disabled=!!busy||!mixed||v.at>=clock.frames;
    el('window').disabled=!!busy||!mixed;
    el('place-line').disabled=frame===v.at;
    el('no-mouth').hidden=!plan[side].avatar;
    el('mouth').hidden=!!plan[side].avatar;
    const length=take?lengthOf(v,take):0;
    const audible=Math.max(0,Math.min(length,clock.frames-v.at));
    el('duration').textContent=!take?problem:!length?'Trim less to use this recording.':
      !audible?'Line begins after this scene. Choose Start here.':
      'Frames '+(v.at+1)+'–'+(v.at+audible)+' · '+(audible/24).toFixed(2)+' s'+
        (audible<length?' · Trimmed at scene end':'')+(v.volume===0?' · Muted':'');
    for(const input of all('line-unit')){
      const k=input.dataset.fsLineUnit;
      if(k==='trim')input.max=take?Math.max(0,take.count-1):1439;
      const value=v[k]+Number(k==='at');
      input.disabled=!!busy;
      input.value=value;
      const read=k==='length'&&!value?'Auto':value+units[k];
      el('reading="'+k+'"').textContent=read;
      input.setAttribute('aria-valuetext',String(read));
    }
    const at=take?sourceFrame(v,take,frame):-1;
    const shape=take?shapeAt(v,take,frame):[0,100];
    const locked=v.keys.some(k=>k[0]===at);
    el('shape').textContent=(at<0?'Outside line':(locked?'Hand set':'Automatic')+' · '+shape[0]+'% open')+
      ' · '+v.keys.length+' / '+markLimit+' keys';
    for(const b of all('lip'))b.disabled=!!busy||at<0||!locked&&(!b.dataset.fsLip||v.keys.length===markLimit);
    const keys=v.keys.filter(([i])=>i>=v.trim&&i<v.trim+length).map(([i])=>v.at+i-v.trim-v.advance)
      .filter(i=>i>=0&&i<clock.frames);
    before=keys.findLast(i=>i<frame);after=keys.find(i=>i>frame);
    el('prior-key').disabled=before===undefined;
    el('after-key').disabled=after===undefined;
  }
  el('listen').oninput=e=>seek(+e.target.value-1);
  el('edit-lines').onclick=()=>{tab('voices');el('line').focus();};
  for(const b of all('speaker'))b.onclick=()=>{
    const next=b.dataset.fsSpeaker;
    if(next==='b'&&!state().partner){el('cast').click();return;}
    side=next;sync();
  };
  el('line').onchange=e=>{
    const version=e.target.value;
    change(({plan,frame})=>{
      if(!version)detach(plan,side);
      else (plan.sound??={})[side]=voiceFor(version,frame);
    });
  };
  el('focus-line').onchange=e=>change(({plan})=>{
    if(e.target.value==='even')delete plan.balance;
    else plan.balance=e.target.value;
  });
  el('detach').onclick=()=>change(({plan})=>detach(plan,side));
  el('place-line').onclick=()=>edit(v=>{v.at=state().frame;});
  el('retry-line').onclick=()=>player.retry();
  for(const input of all('line-unit')){
    const k=input.dataset.fsLineUnit;
    input.oninput=()=>edit(v=>{v[k]=+input.value-Number(k==='at');},input);
    input.onchange=release;
  }
  for(const b of all('lip'))b.onclick=()=>{
    if(!record())return;
    const shape=b.dataset.fsLip?b.dataset.fsLip.split(',').map(Number):[null];
    const at=sourceFrame(here(),record(),state().frame);
    if(at>=0)edit(v=>placeKey(v,at,...shape));
  };
  el('prior-key').onclick=()=>seek(before);
  el('after-key').onclick=()=>seek(after);
  el('window').onclick=()=>{
    const {frame,clock}=state(),n=Math.max(0,Math.min(clock.frames-24,frame-12));
    hear(n,Math.min(n+24,clock.frames));
  };
  el('hear').onclick=()=>{
    if(!record())return;
    const n=here().at;
    hear(n,Math.min(n+lengthOf(here(),record()),state().clock.frames));
  };
  const booth=recordingBooth({el,base,pause,redraw:refresh,
    state:()=>{
      const info=state();
      return {...info,side,actor:(side==='a'?info.lead:info.partner).data.name};
    },
    keep:(role,start,label,id)=>{
      const select=el('line');
      if(![...select.options].some(o=>o.value===id))select.add(new Option(label+' · Voice take',id));
      change(({plan})=>{(plan.sound??={})[role]=voiceFor(id,start);});
      const line=state().plan.sound?.[role];
      return line?.version===id&&line.at===start;
    }});
  return {...player,sync,pending:booth.pending};
}
