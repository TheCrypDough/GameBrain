import { stageSound, rate } from './stage-sound.mjs';
import { bellRun } from './skill-replay.mjs';

// Use the same three windows for both listens. Silence in the middle is the
// evidence. The speed of the rehearsal isn't a measurement of network delay.
const gap=1.15;
export function scheduleBell(context,starts) {
  const raw=stageSound({sound:'bell',seconds:1,cue:'early'});
  const buffer=context.createBuffer(1,raw.length,rate);
  const samples=buffer.getChannelData(0);
  for (let i=0;i<raw.length;i++) samples[i]=raw[i]/65536;
  const begin=context.currentTime+.06;
  const sources=[];
  for (const phase of starts) {
    const source=context.createBufferSource();
    source.buffer=buffer;
    source.connect(context.destination);
    source.start(begin+phase*gap);
    sources.push(source);
  }
  return {begin,last:sources.at(-1)};
}

export function bellListening(box,data) {
  const runs=[bellRun(data),bellRun(data,{forgetB:true})];
  const output=document.createElement('p');
  const buttons=document.createElement('div');
  buttons.className='row';
  const choices=[];
  let active=null;
  const contrast=runs[1].starts.B.includes(1);
  const prompt=contrast?'Listen as B. Compare the middle beat when B remembers the strike and when B loses that history.' :
    'To hear the difference, let one request arrive within 250 ms and add at least one old copy.';
  output.textContent=prompt;
  output.setAttribute('role','status');
  function stop() {
    if (!active) return;
    const {context,timer}=active;
    active=null;
    clearInterval(timer);
    context.close().catch(()=>{});
    choices.forEach(button=>{button.textContent=button.dataset.title;});
  }
  async function listen(index) {
    const again=active?.index===index;
    stop();
    if (again) { output.textContent=prompt; return; }
    const phases=runs[index].starts.B;
    const counts=[0,1,2].map(i=>phases.includes(i)?'strike':'quiet');
    const label=index?'Forgot the strike':'Kept the last event number';
    const names=['First window','Reconnect','Fresh window'];
    let turn;
    try {
      const context=new AudioContext();
      turn={index,context};
      active=turn;
      choices[index].textContent='Stop listening';
      await context.resume();
      if (active!==turn) return;
      const {begin,last}=scheduleBell(context,phases);
      let previous=-1;
      const show=()=>{
        const phase=Math.max(0,Math.floor((context.currentTime-begin)/gap));
        if (phase===previous || phase>2 || active!==turn) return;
        previous=phase;
        output.textContent=`${names[phase]} · ${counts[phase]}`;
      };
      last.onended=()=>{
        if (active!==turn) return;
        stop();
        output.textContent=`${label} · ${counts.join(' → ')}.`;
      };
      show();
      turn.timer=setInterval(show,75);
    } catch {
      if (active && active!==turn) return;
      stop();
      output.textContent=`Playback unavailable. ${label} · ${counts.join(' → ')}.`;
    }
  }
  for (const [i,title] of ['Listen as B','Try without history'].entries()) {
    const button=document.createElement('button');
    button.type='button';
    button.className='quiet';
    button.dataset.title=button.textContent=title;
    button.disabled=i===1 && !contrast;
    button.addEventListener('click',()=>listen(i));
    choices.push(button);
    buttons.append(button);
  }
  box.replaceChildren(buttons,output);
  return ()=>{stop(); output.textContent=prompt;};
}

// Three fixed one-second windows. The lower sound marks the reference and
// the higher sound marks the difference. Render both into one buffer so the
// comparison is independent of timers, screen refresh and output latency.
const cueRate=48000;
export function cueComparison(offsets,scale=1) {
  if(![1,5].includes(scale) || !Array.isArray(offsets) || offsets.length!==3 ||
      !Array.from(offsets).every(n=>Number.isSafeInteger(n)&&Math.abs(n)*scale<=400000)) {
    throw new RangeError('Keep the illustrated difference within 400 ms per cue.');
  }
  const clip=new Float32Array(3*cueRate);
  function tap(at,freq) {
    const length=cueRate*.055;
    for(let i=0;i<length;i++){
      const t=i/cueRate;
      const envelope=Math.min(1,i/48)*Math.exp(-100*t)*(1-i/length);
      const phase=2*Math.PI*freq*t;
      clip[at+i]+=.21*envelope*(Math.sin(phase)+.2*Math.sin(2.72*phase));
    }
  }
  for(const [i,n] of offsets.entries()){
    const center=(i+.5)*cueRate;
    tap(center,420);
    tap(center+Math.round(n*scale*cueRate/1e6),1180);
  }
  return clip;
}

export function deliveryListening(box,comparisons) {
  const add=(tag,text)=>{
    const node=document.createElement(tag);
    node.textContent=text;
    return node;
  };
  const guide=add('p','Listen to three pairs of taps, one per cue. The low tap marks the reference. A higher tap before it means earlier sound, after it means later sound. A match sounds like a single chord.');
  const row=add('div','');
  row.className='row';
  const select=add('select','');
  select.setAttribute('aria-label','Compare timing');
  const output=add('p','');
  output.setAttribute('role','status');
  for(const [i,item] of comparisons.entries()){
    const option=add('option',i?item.name+' vs file':'File vs cut');
    option.value=String(i);
    select.append(option);
  }
  row.append(select);
  let active;
  const buttons=[];
  const current=()=>comparisons[select.selectedIndex];
  function stop(){
    const last=active;
    active=undefined;
    if(last)last.context.close().catch(()=>{});
    const item=current();
    for(const [button,scale] of buttons){
      button.textContent=button.dataset.title;
      button.disabled=item.values.some(n=>Math.abs(n)*scale>400000) ||
        (scale===5 && item.values.every(n=>!n));
    }
    output.textContent=item.line+'.'+(buttons[0][0].disabled?
      ' A difference exceeds 400 ms. Use the numbers to compare these cues.':'');
  }
  async function listen(button,scale){
    const pause=active?.button===button;
    stop();
    if(pause)return;
    const item=current();
    let run;
    try{
      const samples=cueComparison(item.values,scale);
      const context=new AudioContext();
      active=run={context,button};
      button.textContent='Stop listening';
      output.textContent=scale===1?'Playing the measured differences.':'Playing gaps five times wider. The numbers stay at their measured values.';
      await context.resume();
      if(active!==run)return;
      const buffer=context.createBuffer(1,samples.length,cueRate);
      buffer.copyToChannel(samples,0);
      const source=context.createBufferSource();
      source.buffer=buffer;
      source.connect(context.destination);
      source.onended=()=>{if(active===run)stop();};
      source.start();
    }catch{
      if(run && active!==run)return;
      stop();
      output.textContent='Playback unavailable. '+item.line+'.';
    }
  }
  for (const [scale,title] of [[1,'Hear timing'],[5,'Hear gaps at 5×']]){
    const button=add('button',title);
    button.type='button';
    button.className='quiet';
    button.dataset.title=title;
    button.addEventListener('click',()=>listen(button,scale));
    row.append(button);
    buttons.push([button,scale]);
  }
  select.addEventListener('change',stop);
  box.replaceChildren(guide,row,output);
  stop();
  return stop;
}
