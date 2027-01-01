import {setup} from './stage-frame.mjs';
import {sceneModels,fps,frameAt,stageTime} from './stage.mjs';
import {storyCaptions} from './inside-story.mjs';
import {playerLayer} from './inside-frame.mjs';
import {startWalk,walkStep,confirmMark,clockFor,displayClock,sides} from './inside-rules.mjs';
import {cueFor} from './inside-voice.mjs';
import {sampleRate} from './stage-voice.mjs';

// The film and the conversation never play over each other. Keep a
// suspended line's position on the audio clock while the game is paused.
export function soundtrack(sound,shared,quiet){
  let context,source,output,buffer,part,started,held=0;
  function enable(){
    if(!window.AudioContext)return;
    if(!context){
      context=shared??new AudioContext();
      output=context.createGain();
      output.gain.value=quiet?0:1;
      output.connect(context.destination);
    }
    if(context.state==='suspended')void context.resume();
  }
  function elapsed(){
    return held+(source?Math.max(0,context.currentTime-started):0);
  }
  function stop(hold=false){
    held=hold&&part?elapsed():0;
    if(!hold)part=undefined;
    source?.stop();
    source?.disconnect();
    source=null;
  }
  function audio(pcm){
    const result=context.createBuffer(1,pcm.length,sampleRate);
    const samples=result.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=pcm[i]/32768;
    return result;
  }
  function begin(mix,offset,duration){
    if(offset>=mix.duration)return;
    source=context.createBufferSource();
    source.buffer=mix;source.connect(output);
    started=context.currentTime;
    source.start(0,offset,duration);
  }
  return {
    enable,
    mute(silent){quiet=silent;if(output)output.gain.value=silent?0:1;},
    start(first,end){
      stop();
      if(!sound||!context)return;
      buffer??=audio(sound.pcm);
      begin(buffer,first/fps,(end-first)/fps);
    },
    say(line,replay=false){
      if(!context||!line){stop();return;}
      if(line!==part||replay){stop();part=line;}
      if(source||held*sampleRate>=line.pcm.length)return;
      const mix=audio(line.pcm);
      begin(mix,held,mix.duration-held);
    },
    pose(){return part?.mouths[Math.floor(elapsed()*fps)];},
    stop,
    close(){stop();output?.disconnect();if(context&&!shared)void context.close();}
  };
}

export async function loadPicture(spec,canvas,media){
  const {plan}=spec;
  const draw=setup(spec,canvas);
  try{
    if(plan.plate)await draw.loadImage(media.plate);
    for(const [key] of sceneModels(plan))await draw.loadModel(media[key],key);
    return draw;
  }catch(error){draw.close();throw error;}
}

// Borrow the editor's existing canvas for the duration of a rehearsal.
export function lendCanvas(dialog,canvas){
  const original=document.createComment('Stage monitor');
  const label=canvas.getAttribute('aria-label'),index=canvas.getAttribute('tabindex');
  const target=dialog.querySelector('[data-ip-stage]');
  canvas.replaceWith(original);
  canvas.dataset.ipStage='';
  canvas.tabIndex=0;
  canvas.setAttribute('aria-label',target.getAttribute('aria-label'));
  target.replaceWith(canvas);
  return ()=>{
    delete canvas.dataset.ipStage;
    if(index===null)canvas.removeAttribute('tabindex');else canvas.setAttribute('tabindex',index);
    if(label===null)canvas.removeAttribute('aria-label');else canvas.setAttribute('aria-label',label);
    original.replaceWith(canvas);
  };
}

export function playPicture(root,spec,draw,sound,session={}){
  const el=k=>root.querySelector('[data-ip-'+k+']');
  const {figures,plan}=spec;
  const canvas=el('stage');
  const film=stageTime(plan);
  const captions=spec.cues&&storyCaptions(el,spec.cues,film);
  captions?.bind(spec.settings);
  const keys=new Set();
  const voice=soundtrack(sound,session.context,session.quiet);
  let lines=session.lines??{};
  const audible=()=>!!window.AudioContext&&(!!sound||Object.keys(lines).length>0);
  const listenForAudio=()=>{if(audible())voice.enable();};
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let play=spec.settings,walk,control,choice,phase='ready',paused=false,entry;
  let start=0,end=0,frame=0,position=0,last=0,then=0,raf,muted=!!session.quiet,lastDraw,shownSide;
  function drawFrame(n,force=false){
    if(!force&&!control&&lastDraw===n)return;
    const {interval}=frameAt(plan,n);
    el('clock').textContent='Shot '+(interval.index+1)+' · '+displayClock(n);
    frame=n;lastDraw=n;
    if(phase==='opening'||phase==='ending')captions?.show(phase,n,walk?.chosen);
    const pixels=Math.min(1280,Math.max(560,Math.round(canvas.clientWidth*Math.min(1.7,devicePixelRatio))));
    const returning=!control&&walk?.chosen&&walk.floor?.routes[walk.chosen].face;
    draw(n,plan,Math.min(1,pixels/film.width),false,sound?.mouths,returning?{returnMark:walk}:control);
  }
  const filming=()=>phase==='opening'||phase==='ending';
  function refresh(){
    const playing=filming()||phase==='move';
    el('play').textContent=playing?paused?'Resume':'Pause':phase==='done'?'Play again':'Play';
    el('play').disabled=false;
    el('mute').hidden=!audible();
    el('mute').textContent=muted?'Unmute':'Mute';
    el('restart').disabled=false;
    el('skip').disabled=false;
    el('skip').hidden=phase!=='opening'&&phase!=='ready';
    el('turn').hidden=phase!=='move'||paused;
    el('result').hidden=phase!=='done';
    el('back').disabled=false;
    el('back').hidden=phase!=='done';
    el('state').textContent=paused?'Paused':phase==='ready'?'Ready':phase==='opening'?'Opening':
      phase==='move'?walk.chosen?'Action':'Your move':phase==='ending'?'Consequence':'End';
    root.dataset.ipMode=paused?'paused':phase;
    el('question').textContent=play.question;
    for(const side of sides){
      el(side).textContent=(side==='left'?'← ':'')+play[side].label+(side==='right'?' →':'');
      el(side).disabled=!!walk?.chosen;
    }
    if(choice){
      el('answer').textContent=choice.label;
      el('outcome').textContent=choice.reply;
    }
    captions?.show(phase,frame,walk?.chosen,entry==='Took control early');
    session.decided?.(phase==='done'?walk.chosen:null);
    shownSide=undefined;
  }
  function prompt(){
    const chat=walk.chat,visit=chat?.visit;
    const state=walk.chosen?'chosen':walk.aim?'walk-'+walk.aim:visit?.row?.id+'-'+walk.side;
    if(shownSide===state)return;
    shownSide=state;
    const talking=!!visit?.conversing;
    el('exchange').hidden=!talking;el('routes').hidden=talking;
    el('talk').hidden=!chat;
    if(talking){
      const {row}=visit;
      const spoken=lines[cueFor(row.id)];
      voice.say(spoken);
      el('repeat').hidden=!spoken||!audible();
      const can=id=>row.options.some(action=>action.id===id);
      el('speaker').textContent=row.id==='choice'?'You':chat.talk.name;
      el('line').textContent=row.id==='choice'?chat.talk.choice:row.line;
      el('memory').textContent=row.id==='choice'?'Promise made · Return to hear their answer.':
        visit.returned?(chat.talk.gate==='none'?'They remember your promise.':'Path open · '+play[chat.talk.gate].label):'';
      el('ask').hidden=!can('ask');
      el('promise').hidden=!can('choose');
      el('promise').textContent=chat.talk.choice;
      el('retract').hidden=!can('undo');
      el('away').textContent=row.id==='choice'?'Step away and remember':'Step away';
      return;
    }
    voice.stop();
    const waiting=walk.aim==='talk';
    if(chat){
      el('talk').textContent=(visit.seen?'Return to ':'Talk to ')+chat.talk.name;
      el('talk').disabled=!!walk.chosen||waiting;
    }
    const ready=walk.side&&!walk.aim&&!walk.chosen&&!chat?.locked(walk.side);
    el('choose').disabled=!ready;
    el('choose').textContent=ready?'Confirm · '+play[walk.side].label:'Confirm';
    for(const key of sides){
      el(key).setAttribute('aria-pressed',String(key===(walk.aim??walk.side)));
      el(key).disabled=!!walk.chosen;
      el(key).textContent=(chat?.locked(key)?'Locked · ':'')+(key==='left'?'← ':'')+play[key].label+(key==='right'?' →':'');
    }
    const gate=chat?.talk.gate;
    el('prompt').textContent=walk.chosen?play[walk.chosen].label:waiting?'Walking over to '+chat.talk.name+'…':
      walk.aim?'Walking to the '+walk.aim+' mark…':ready?'Press Space or confirm. You can still change sides.':
      gate&&gate!=='none'&&chat.locked(gate)?(visit.remembered()?'Return to ':'Make a promise and return to ')+
        chat.talk.name+' to unlock “'+play[gate].label+'”.':
      visit?.returned&&gate!=='none'?'You unlocked “'+play[gate].label+'”. Choose either path.':
      'Tap a choice to walk there, or move with WASD or the arrows.';
  }
  function stop(hold=false){
    voice.stop(hold);keys.clear();cancelAnimationFrame(raf);
  }
  function clear(){
    stop();
    control?.dispose();control=null;walk=null;choice=null;paused=false;lastDraw=undefined;entry=undefined;
  }
  function focus(){
    canvas.focus({preventScroll:true});
  }
  function run(){
    const now=performance.now();
    last=then=now;paused=false;
    if(filming()){
      start=position;
      voice.start(position,end);
    }
    refresh();if(walk&&phase==='move')prompt();
    raf=requestAnimationFrame(step);
  }
  function pause(){
    if(paused||(!filming()&&phase!=='move'))return;
    stop(true);paused=true;refresh();
  }
  function finish(){
    stop();phase='done';paused=false;refresh();
    const next=el('next');
    (next&&!next.hidden?next:el('back')).focus({preventScroll:true});
  }
  function watch(a,b,part){
    position=a;end=b;phase=part;
    drawFrame(a,true);run();focus();
  }
  function enter(route='Watched'){
    clear();
    entry=route;
    walk=startWalk(play,figures,plan);
    control=playerLayer(walk,plan,still);
    phase='move';drawFrame(play.at,true);run();focus();
  }
  function resolve(){
    choice=play[walk.chosen];
    const tail=clockFor(choice,film);
    if(!tail){finish();return;}
    control.dispose();control=null;
    watch(tail.start,tail.end,'ending');
  }
  function step(now){
    if(paused)return;
    if(filming()){
      position=start+Math.max(0,now-then)*fps/1000;
      if(position>=end){
        drawFrame(end-1);
        if(phase==='opening')enter();else finish();
        return;
      }
      drawFrame(Math.floor(position));
    }else if(phase==='move'){
      const pressed=(a,b)=>Number(keys.has(a)||keys.has(b));
      const dx=pressed('ArrowRight','KeyD')-pressed('ArrowLeft','KeyA');
      const dz=pressed('ArrowDown','KeyS')-pressed('ArrowUp','KeyW');
      const prior=!!walk.chat?.visit.conversing;
      walkStep(walk,dx,dz,Math.max(0,(now-last)/1000));
      last=now;
      prompt();
      if(walk.chat){
        const player=walk.chat.visit.row?.id==='choice';
        const shape=voice.pose();
        walk.mouth=player?shape:undefined;
        walk.chat.actor.mouth=player?undefined:shape;
      }
      drawFrame(play.at);
      if(!prior&&walk.chat?.visit.conversing){
        (el('promise').hidden?el('away'):el('promise')).focus({preventScroll:true});
      }
      if(walk.done){resolve();return;}
    }else return;
    raf=requestAnimationFrame(step);
  }
  function audition(settings,at=0,active=lines){
    lines=active;
    clear();play=settings;phase='ready';captions?.bind(play);
    drawFrame(at,true);refresh();
  }
  const events=new AbortController();
  const listen=(node,type,handler)=>node.addEventListener(type,handler,{signal:events.signal});
  listen(el('play'),'click',()=>{
    listenForAudio();
    if(paused){run();focus();}
    else if(phase==='ready'||phase==='done'){clear();watch(0,play.at+1,'opening');}
    else pause();
  });
  listen(el('skip'),'click',()=>{listenForAudio();enter('Took control early');});
  listen(el('back'),'click',()=>{listenForAudio();enter('Retried at the choice');});
  listen(el('restart'),'click',()=>audition(play));
  listen(el('mute'),'click',()=>{
    listenForAudio();
    muted=!muted;voice.mute(muted);session.changed?.(muted);
    el('mute').textContent=muted?'Unmute':'Mute';
  });
  listen(el('repeat'),'click',()=>{
    if(paused||phase!=='move'||!walk?.chat?.visit.conversing)return;
    listenForAudio();
    voice.say(lines[cueFor(walk.chat.visit.row.id)],true);
  });
  function talk(){
    if(phase!=='move'||!walk?.chat||walk.chosen||paused||walk.chat.visit.conversing)return;
    keys.clear();
    walk.aim='talk';
    prompt();focus();
  }
  listen(el('talk'),'click',talk);
  for(const [key,action] of Object.entries({promise:'choose',away:'leave',ask:'ask',retract:'undo'})){
    listen(el(key),'click',()=>{
      if(phase!=='move'||paused||!walk?.chat?.visit.conversing)return;
      walk.chat.say(action);prompt();
      if(action==='leave')el('talk').focus({preventScroll:true});
      else el('away').focus({preventScroll:true});
    });
  }
  for(const side of sides)listen(el(side),'click',()=>{
    if(phase!=='move'||!walk||walk.chosen||paused||walk.chat?.visit.conversing)return;
    keys.clear();walk.aim=side;prompt();
  });
  function confirm(){
    if(!paused&&phase==='move'&&!walk.aim&&confirmMark(walk,play)){
      keys.clear();refresh();prompt();focus();
    }
  }
  listen(el('choose'),'click',confirm);
  listen(window,'keydown',event=>{
    if(event.altKey||event.ctrlKey||event.metaKey||event.target.matches?.('textarea,input,select,[contenteditable]'))return;
    if(event.code==='Escape'){pause();return;}
    if(phase!=='move'||paused||walk.chat?.visit.conversing)return;
    if(event.code==='KeyE'&&document.activeElement===canvas&&!event.repeat){talk();return;}
    if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(event.code)){
      if(document.activeElement!==canvas&&!el('turn').contains(event.target))return;
      event.preventDefault();keys.add(event.code);
    }else if((event.code==='Space'||event.code==='Enter')&&document.activeElement===canvas){
      event.preventDefault();if(!event.repeat)confirm();
    }
  });
  listen(window,'keyup',event=>keys.delete(event.code));
  listen(canvas,'blur',()=>keys.clear());
  listen(window,'blur',pause);
  listen(document,'visibilitychange',()=>{if(document.hidden)pause();});
  listen(window,'pagehide',e=>{
    if(e.persisted)pause();else close();
  });
  listen(canvas,'webglcontextlost',()=>{pause();el('problem').textContent='Graphics interrupted. Reopen the scene to continue.';});
  function close(){
    events.abort();clear();voice.close();draw.close();
  }
  try{audition(play)}catch(error){close();throw error;}
  function observation(){
    const chat=walk?.chat;
    return {slot:play.slot,at:play.at,entry,chosen:walk?.chosen,finished:phase==='done',
      talk:!!play.talk,gate:play.talk?.gate,muted,audible:audible(),voiced:Object.keys(lines).length,
      met:chat?.visit.seen,promise:chat?.visit.remembered(),returned:chat?.visit.returned,
      locked:chat?sides.find(side=>chat.locked(side)):undefined};
  }
  return {audition,close,pause,observation,get frame(){return frame;}};
}
