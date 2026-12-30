import {recordingBooth} from './stage-recorder.mjs';
import {listener} from './stage-listen.mjs';
import {performing} from './stage-acting.mjs';
import {actingDesk} from './stage-acting-client.mjs';
import {voiceFor,removeLine,speakerSlots,sourceFrame,lengthOf,shapeAt,markLimit,placeKey,speechJumps} from './stage-voice.mjs';

function waveform(canvas,clock,sound,slot,sources){
  const c=canvas.getContext('2d'),w=canvas.width/clock.frames;
  c.fillStyle='#111b1a';c.fillRect(0,0,canvas.width,canvas.height);
  c.font='bold 25px sans-serif';
  for(const key of Object.keys(sound)){
    const side=key[0];
    const v=sound[key],take=sources.get(v?.version);
    if(!take)continue;
    const y=side==='a'?23:69;
    c.fillStyle=key===slot?'#28423b':'#20302c';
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
  const selected=sound[slot],beat=selected?.beat;
  if(!beat)return;
  const accent=selected.at+beat.offset,y=slot[0]==='a'?23:69;
  function flag(at,centre){
    if(at<0||at>=clock.frames)return;
    const x=at*w;
    c.fillStyle='#fff5c6';
    c.fillRect(x,centre-19,3,38);
    c.beginPath();c.moveTo(x-6,centre-18);c.lineTo(x+9,centre-18);c.lineTo(x+1.5,centre-7);c.fill();
  }
  if(performing(beat,'speaker'))flag(accent,y);
  if(performing(beat,'listener'))flag(accent+beat.lag,92-y);
}

function dialogueDesk({el,base,request,loading,place,state}){
  const panel=el('dialogue');
  if(!panel)return {sync(){},entry(){return false}};
  const sheet=JSON.parse(panel.dataset.fsDialogue);
  const lines=el('lines-list'),copy=el('line-copy'),invite=el('line-invite'),takes=el('line-choice');
  const use=el('line-use'),review=el('line-review'),status=el('line-state'),timing=el('line-span');
  const url=base+'/film-stage?speech='+sheet.board;
  const studio=base+'/content/voice/auditions';
  const selected=()=>sheet.lines[lines.selectedIndex];
  const take=()=>selected()?.takes.find(t=>t.job===takes.value);
  const report=message=>{status.textContent=message};
  for(const [i,item] of sheet.lines.entries()){
    lines.add(new Option((i+1)+'. '+item.name+' · '+item.text.slice(0,54).toWellFormed(),item.cue));
  }
  function sync(){
    const info=state(),t=take();
    el('line-update').disabled=!!info.busy;
    use.disabled=!!info.busy;
    timing.hidden=use.hidden=review.hidden=!t;
    if(!t)return;
    review.href=studio+'/'+t.mission;
    const frames=info.clock.frames-info.frame;
    const target=info.side.toUpperCase();
    const prior=info.plan.sound?.[info.side];
    const same=!!prior&&t.pin===prior.version;
    const which=same?'Move '+target+'’s line':prior?'Replace '+target+'’s line':'Place on '+target;
    const set=same&&prior.at===info.frame;
    use.disabled=!!info.busy||set;
    use.textContent=set?'On '+target+' at frame '+(info.frame+1):which+' at frame '+(info.frame+1)+(t.pin?'':' and pin');
    timing.textContent=(frames/24).toFixed(2)+' s left · '+(t.ms/1000).toFixed(2)+' s of speech'+
      (t.ms*24>frames*1000?' · The ending will be cut off. Move earlier or lengthen the shot.':'');
  }
  function display(job){
    const line=selected();
    copy.textContent=line.name+' · '+line.text;
    invite.hidden=!line.canRead;
    if(line.canRead)invite.href=studio+'?scriptCue='+line.cue;
    else invite.removeAttribute('href');
    takes.replaceChildren();
    for(const [i,t] of line.takes.entries()){
      takes.add(new Option((i+1)+'. Take '+t.pick+' · '+t.voice+' · '+t.pace+' · '+(t.ms/1000).toFixed(2)+' s',t.job));
    }
    el('line-choices').hidden=!takes.options.length;
    if(job)takes.value=job;
    report(!line.canRead?'Use the recording booth for this line.':!takes.options.length?
      'Record against picture below or run an audition, then check for readings.':'');
    sync();
  }
  lines.onchange=()=>display();
  takes.onchange=()=>{report('');sync();};
  el('line-update').onclick=async()=>{
    if(state().busy)return;
    try{
      const current=take()?.job;
      const fresh=await loading(()=>request(url+(current?'&reading='+current:'')));
      sheet.lines=fresh.lines;
      display(selected().takes.some(v=>v.job===current)?current:undefined);
      if(take())report('Latest readings first. Choose one for the selected performer.');
    }catch(error){report(error.message)}
  };
  use.onclick=async()=>{
    const t=take(),{frame,side,busy}=state();
    if(!t||busy||!panel.open)return;
    const cue=lines.value;
    report('Checking this take…');
    try{
      const {label,version,speech}=await loading(()=>request(url,{cue,job:t.job}));
      t.pin=version;
      if(!place(side,frame,label,version,speech))throw Error('The take is pinned. Select it under Voice take.');
      report('Take '+t.pick+' placed. Play the line, then save the scene to keep it.');
    }catch(error){report(error.message)}
  };
  display();
  async function entry(){
    if(!/^#reading-[0-9a-f]{64}$/u.test(location.hash))return false;
    const job=location.hash.slice(9);
    if(!sheet.lines.some(v=>v.takes.some(t=>t.job===job))){
      try{sheet.lines=(await loading(()=>request(url+'&reading='+job))).lines;}
      catch{/* Reopen a withdrawn board using its own source links. */}
    }
    const line=sheet.lines.find(v=>v.takes.some(t=>t.job===job));
    panel.open=true;
    if(line){lines.value=line.cue;display(job);}
    else{
      takes.selectedIndex=-1;sync();
      report('That reading is unavailable here. Check its production board and audition.');
    }
    return true;
  }
  return {sync,entry};
}

export function voiceDesk({url,base,request,loading,el,all,state,seek,tab,change,refresh,hear,release,pause}){
  const player=listener(url,refresh);
  let side='a',before,after,previous,previousSide;
  const here=()=>state().plan.sound?.[side];
  const acting=actingDesk({el,all,state,change,hear,here,role:()=>side,release});
  const record=()=>player.sources.get(here()?.version);
  const edit=(f,control)=>change(({plan})=>{if(plan.sound?.[side])f(plan.sound[side]);},control);
  const units={at:'',trim:'',length:'',volume:'%',advance:'',amount:'%'};
  const parts=el('performances'),add=el('add-line'),primary=el('main-line');
  let view='';
  function moves(sound,busy){
    const keys=speakerSlots(side[0]);
    const used=keys.filter(k=>sound?.[k]);
    if(!used.includes(side)&&side!==keys[used.length])side=side[0];
    const label=key=>key.toUpperCase()+(key.length===1?' · Crew focus':'')+
      (sound?.[key]?' · Frame '+(sound[key].at+1):' · New line');
    const rows=keys.filter(k=>used.includes(k)||k===side);
    const stamp=rows.map(label).join('|');
    if(stamp!==view){
      parts.replaceChildren(...rows.map(k=>new Option(label(k),k)));
      view=stamp;
    }
    parts.value=side;
    parts.disabled=!!busy;
    el('line-picker').hidden=!used.length;
    add.disabled=!!busy||used.length>=keys.length||!sound?.[side];
    add.textContent=used.length===keys.length?'Four lines in use':'+ Another line';
    primary.hidden=side.length===1||!sound?.[side];
    primary.disabled=!!busy;
    const tip=el('line-tip');
    tip.textContent=!sound?.[side]&&used.length?'Move the playhead and choose a recording for '+side.toUpperCase()+'. Your other lines stay in place.':
      used.length>1?'The crew directs one line per actor. Save the focus lines before asking.':'';
    tip.hidden=!tip.textContent;
    el('collision').hidden=true;
  }
  function overlaps(sound,v,take,clock){
    if(!take||!v)return;
    const limit=Math.min(clock.frames,v.at+lengthOf(v,take));
    const collides=speakerSlots(side[0]).filter(k=>{
      const other=sound[k],clip=player.sources.get(other?.version);
      return clip&&k!==side&&other.at<limit&&other.at+lengthOf(other,clip)>v.at;
    });
    if(!collides.length||limit<=v.at)return;
    el('collision').hidden=false;
    const next=Math.min(...collides.map(k=>sound[k].at).filter(at=>at>v.at));
    el('conflict').textContent='This voice overlaps '+collides.join(', ').toUpperCase()+
      '. Both play. The later entrance controls the face. At equal starts the first line in the list wins.';
    const trim=el('trim-line');
    trim.hidden=!Number.isFinite(next);
    trim.disabled=!!state().busy;
    trim.onclick=()=>edit(line=>{line.length=next-line.at;});
  }
  parts.onchange=()=>{
    const key=parts.value;
    const v=state().plan.sound?.[key];
    side=key;
    if(v)seek(Math.min(v.at,state().clock.frames-1));
    sync();
  };
  add.onclick=()=>{
    const free=speakerSlots(side[0]).find(k=>!state().plan.sound?.[k]);
    if(!free)return;
    pause();side=free;sync();el('line').focus();
  };
  primary.onclick=()=>{
    const key=side,first=key[0];
    if(key===first||!here())return;
    side=first;
    change(({plan:{sound}})=>{[sound[first],sound[key]]=[sound[key],sound[first]];});
    parts.focus();
  };
  function sync(){
    const {plan,partner,clock,frame,lead,busy}=state(),{sound}=plan;
    if(!partner&&side[0]==='b')side='a';
    moves(sound,busy);
    dialogue.sync();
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
      b.setAttribute('aria-pressed',String(key===side[0]));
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
    el('no-mouth').hidden=!plan[side[0]].avatar;
    el('mouth').hidden=!!plan[side[0]].avatar;
    overlaps(sound,v,take,clock);
    acting(v,!!mixed);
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
    const timed=!!(v.speech&&take?.speech);
    el('timing-option').hidden=!take?.speech&&!v.speech;
    el('speech').checked=!!v.speech;
    el('speech').disabled=!!busy;
    el('check-words').hidden=!timed;
    const jumps=speechJumps(v,take,clock.frames,frame);
    for(const button of all('phoneme')){
      const target=jumps[button.dataset.fsPhoneme];
      button.disabled=!!busy||target===undefined;
      button.onclick=()=>{if(target!==undefined)seek(target);};
    }
    const mark=timed&&take.articulation[at];
    const how=locked?'Hand set':!mark?'Volume':mark==='p'?'M, B or P':
      mark==='o'||mark==='u'?'Round vowel':mark==='e'?'Wide vowel':mark==='.'?'Rest':'Speech';
    el('shape').textContent=(at<0?'Outside line':how+' · '+shape[0]+'% open')+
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
      if(!version)removeLine(plan,side);
      else (plan.sound??={})[side]=voiceFor(version,frame);
    });
  };
  el('focus-line').onchange=e=>change(({plan})=>{
    if(e.target.value==='even')delete plan.balance;
    else plan.balance=e.target.value;
  });
  el('detach').onclick=()=>change(({plan})=>removeLine(plan,side));
  el('place-line').onclick=()=>edit(v=>{v.at=state().frame;});
  el('retry-line').onclick=()=>player.retry();
  el('speech').onchange=e=>{
    const use=e.target.checked;
    edit(v=>{if(use)v.speech=true;else delete v.speech;});
  };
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
  function place(role,start,label,id,speech=false){
    const select=el('line');
    if(![...select.options].some(o=>o.value===id))select.add(new Option(label+' · Voice take',id));
    change(({plan})=>{
      const prior=plan.sound?.[role];
      if(prior?.version===id)prior.at=start;
      else (plan.sound??={})[role]={...voiceFor(id,start),...(speech&&{speech:true})};
    });
    const line=state().plan.sound?.[role];
    return line?.version===id&&line.at===start;
  }
  const dialogue=dialogueDesk({el,base,request,loading,place,state:()=>({...state(),side})});
  const booth=recordingBooth({el,base,pause,redraw:refresh,
    state:()=>{
      const info=state();
      return {...info,side,actor:(side[0]==='a'?info.lead:info.partner).data.name};
    },
    keep:place});
  function selectLine(slot){
    if(state().plan.sound?.[slot]){side=slot;sync();}
  }
  return {...player,sync,entry:dialogue.entry,pending:booth.pending,selectLine,selected:()=>side};
}
