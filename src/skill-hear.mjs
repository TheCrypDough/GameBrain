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
