import {roles,positions,starter,makeStage} from './rules.mjs';
import {playback} from './playback.mjs';

const root=document.querySelector('[data-auditions]');
const get=s=>root.querySelector(s),all=s=>root.querySelectorAll(s);
const pair=JSON.parse(root.dataset.config);
const result=get('[data-aa-result]'),set=get('[data-set]'),sound=get('[data-aa-sound]');
const speaker=get('[data-speaker]'),caption=get('[data-dialogue]');
let stage=makeStage(pair);

function draw(){
  const {speaking,room,x,world,stats}=stage.read(),inside=room==='platform';
  const heard=stage.heard();
  get('[data-location]').textContent=inside?'Platform · '+x+' m':'In the hall';
  get('[data-walk]').value=x;
  get('[data-walk]').disabled=!inside;
  get('[data-go=hall]').textContent=inside?'Leave':'Return';
  get('[data-interrupt]').disabled=!speaking;
  get('[data-audio-loss]').disabled=!speaking||speaking.source==='fallback';
  get('[data-listener]').setAttribute('transform','translate('+(60+50*x)+' 245)');
  get('[data-signal-state]').textContent=world.departed?'Tram departed':world.lit?'Green light':'Red light';
  set.dataset.room=room;
  set.dataset.lamp=world.lit?'lit':'dark';
  set.dataset.tram=world.departed?'gone':'waiting';
  set.setAttribute('aria-label',(inside?'On the platform at '+x+' metres.':'Outside in the hall.')+
    (world.lit?' Green light.':' Red light.')+(world.departed?' Tram departed.':' Tram waiting.'));
  for(const [i,r] of roles.entries()){
    const select=key=>get('[data-'+key+'='+r+']');
    select('person').classList.toggle('aa-speaking',speaking?.to===r);
    select('heard').textContent=heard[i]?'In range':inside?'Move closer':'Out of earshot';
    select('greet').disabled=!heard[i];
    select('ask-signal').disabled=!heard[i];
  }
  for(const button of all('[data-try]'))button.disabled=!inside;
  for(const label of all('[data-count]')){
    const key=label.dataset.count;
    label.textContent=key==='firstMs'?(stats.firstMs===null?'—':stats.firstMs+' ms'):stats[key];
  }
}

const audio=playback({
  begin(job,ms,label){
    if(!stage.start(job.id,ms))return;
    result.textContent=label+(job.source==='fallback'?' · Fallback':'')+' · Speaking';
    if(ms!==null)result.dataset.played=job.to+'.'+job.clip;
    draw();
  },
  finish(job){
    if(!stage.finish(job.id))return;
    result.textContent=job.action?.type==='depart'?'The tram has left. Reset to try a different reading.':
      job.action?.type==='light'?'Green light. Ask the conductor to ring.':
      job.source==='fallback'?'Fallback finished.':'Line finished.';
    draw();
  },
  fail(job){
    const backup=stage.lose(job.id);
    if(backup)present(backup);
    else if(stage.read().speaking?.id===job.id){
      // If the fallback recording fails, its written line still works.
      audio.play(job,null,stage.read().x,positions[job.to],true);
    }
  }
});

function present(job){
  const actor=pair[job.to];
  speaker.textContent=actor.name;
  caption.textContent=job.text;
  result.textContent='Starting line…';
  delete result.dataset.played;
  draw();
  audio.play(job,actor.clips?.[job.clip],stage.read().x,positions[job.to]);
}

function ask(who,cue){
  try{present(stage.ask(who,cue,get('[data-call]').value))}
  catch(error){result.textContent=error.message}
}
function cut(){
  if(!stage.interrupt())return;
  audio.stop();
  result.textContent='Stopped. No action or memory from this line.';
  draw();
}
function walk(room,x){
  const before=stage.read().speaking;
  stage.move(room,x);
  if(before&&!stage.read().speaking){
    audio.stop();
    result.textContent='Out of earshot. The line stopped.';
  }else if(before)audio.move(x,positions[before.to]);
  else result.textContent=room==='hall'?'The hall is quiet. Return to speak.':
    stage.heard().some(Boolean)?'Choose an actor in range.':'Move closer to an actor.';
  draw();
}

get('[data-walk]').oninput=event=>walk('platform',Number(event.currentTarget.value));
for(const button of all('[data-go]')){
  button.disabled=false;
  button.onclick=()=>{
    const k=button.dataset.go,{x,room}=stage.read();
    if(k==='hall')walk(room==='platform'?'hall':'platform',x);
    else walk('platform',positions[k]??6);
  };
}
for(const button of all('[data-greet]'))button.onclick=()=>ask(button.dataset.greet,'hello');
for(const button of all('[data-ask-signal]'))button.onclick=()=>ask(button.dataset.askSignal,'signal');
for(const button of all('[data-try]'))button.onclick=()=>ask(get('[data-to]').value,button.dataset.try);
get('[data-interrupt]').onclick=cut;
get('[data-audio-loss]').onclick=()=>{
  const job=stage.read().speaking;
  if(job&&job.source!=='fallback')audio.fail(job);
};
get('[data-reset]').disabled=false;
get('[data-reset]').onclick=()=>{
  audio.stop();
  stage=makeStage(pair);
  speaker.textContent='Last call';
  caption.textContent='Get a green light before the conductor rings the bell.';
  result.textContent='Back at the start. The actors have forgotten your call sign.';
  delete result.dataset.played;
  draw();
};
sound.disabled=false;
sound.onclick=()=>{
  cut();
  const on=sound.getAttribute('aria-pressed')!=='true';
  sound.setAttribute('aria-pressed',String(on));
  sound.textContent=on?'Sound on':'Sound off';
  audio.sound(on);
  result.textContent=on?'Recordings where chosen. A cue tone accompanies other lines.':'Captions only.';
};
window.addEventListener('pagehide',cut);
document.addEventListener('visibilitychange',()=>{if(document.hidden)cut()});
draw();

const setup=get('[data-setup]');
if(setup){
  const cards=JSON.parse(root.dataset.actors);
  const field=name=>setup.elements.namedItem(name);
  for(const role of roles){
    const select=field(role);
    const display=()=>{
      const actor=select.value==='sample'?starter[role]:cards[select.value];
      get('[data-lines='+role+']').textContent=actor?
        'Greeting · '+actor.greeting+'   /   Fallback · '+actor.fallback:'Pick an actor to review their lines.';
    };
    display();
    select.onchange=()=>{
      field(role+'Greeting').value=field(role+'Fallback').value='';
      if(role==='first')field('question').value=field('expected').value='';
      get('[data-save-info]').textContent=role==='first'?
        'New operator. Choose recordings and a known fact if you want them.':'New conductor. Choose recordings if you want them.';
      display();
    };
  }
  setup.addEventListener('invalid',event=>{
    const details=event.target.closest('details');
    if(details)details.open=true;
  },true);
  get('[data-save-pair]').disabled=false;
}
const reading=get('[data-live-reading]');
reading?.addEventListener('submit',()=>{
  reading.querySelector('button').disabled=true;
  reading.querySelector('[role=status]').textContent='Reading seven lines on the Studio host. Stay on this page.';
});
window.addEventListener('pageshow',()=>{
  if(reading){
    reading.querySelector('button').disabled=false;
    reading.querySelector('[role=status]').textContent='';
  }
});
