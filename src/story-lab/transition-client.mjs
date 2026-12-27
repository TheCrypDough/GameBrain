import {stageCamera} from '../rooms/story-stage.mjs';
import {signalRoom} from './room.mjs';
import {endFrame,fps} from './rehearsal.mjs';
import {cueAdvice} from './scene.mjs';

const root=document.querySelector('[data-transition]');
const {a,b,arm}=JSON.parse(root.dataset.transition);
const find=s=>root.querySelector(s);
const slider=find('[data-st-frame]'),run=find('[data-run-cut]');
const sw=[...root.querySelectorAll('[data-see]')];
const first=-a.payoff,last=b.reveal-1;
const form=find('[data-opening-form]'),edit=form?.elements.opening;
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
let at=-1,timer=0,custom=false;
const players=[a,b].map((scene,i)=>{
  const canvas=find('[data-shot="'+i+'"]');
  let view,failed=false;
  return active=>{
    if(!canvas)return true;
    canvas.hidden=!active||failed;
    if(!active||failed)return !active;
    try{
      view??=scene.set?stageCamera(canvas,scene.set,800):signalRoom(canvas);
      const frame=i?at:endFrame(a)+at;
      const skip=i&&at===b.handoff;
      view.draw({scene,frame:reduce&&!skip?(i?0:endFrame(a)-a.payoff):frame,
        branch:i?null:arm,view:i?skip?'choice':'opening':'payoff',reduced:reduce});
      return true;
    }catch{
      failed=canvas.hidden=true;
      return false;
    }
  };
});

function pause(resume=false){
  const playing=!!timer;
  cancelAnimationFrame(timer);
  timer=0;
  if(resume&&playing)run.dataset.paused='yes';
  else if(!resume)delete run.dataset.paused;
  run.textContent=run.dataset.paused?'Continue':'Play cut';
}
function paint(){
  const end=at<0,skip=at===b.handoff;
  const title=end?'Last line':skip?'After Skip':custom?'My line':'Opening';
  const label=title+' · F'+(end?endFrame(a)+at:at);
  const opening=custom?edit.value.trim():b.opening;
  const line=end?a[arm+'Later']:skip?b.reminder:opening;
  const set=(key,text)=>{const el=find(key);if(el.textContent!==text)el.textContent=text};
  set('[data-st-label]',label);
  set('[data-st-line]',line);
  set('[data-st-clue]',skip?b.clue:'');
  find('[data-st-clue]').hidden=!skip;
  set('[data-compare-opening]',opening);
  find('[data-st-card]').hidden=players.map((draw,i)=>draw(i===Number(!end))).every(Boolean);
  slider.value=String(skip?last:at);
  slider.setAttribute('aria-valuetext',label);
  for(const button of sw)button.setAttribute('aria-pressed',String(button.dataset.see===(end?'end':skip?'skip':'start')));
}
function jump(frame,focus=false){
  pause();
  at=frame;
  paint();
  if(focus){
    const view=find('[data-transition-screen]');
    if(view.getBoundingClientRect().bottom<100||view.getBoundingClientRect().top>innerHeight/2)
      view.scrollIntoView({block:'start'});
  }
}
for(const button of sw)button.onclick=()=>jump({end:-1,start:0,skip:b.handoff}[button.dataset.see]);
slider.oninput=()=>jump(slider.valueAsNumber);
run.onclick=()=>{
  if(timer){pause(true);return}
  const from=run.dataset.paused==='yes'?at:first;
  delete run.dataset.paused;
  const start=performance.now();
  const draw=now=>{
    const n=from+Math.floor(Math.max(0,now-start)*fps/1000);
    if(at!==n){at=Math.min(last,n);paint()}
    if(n>last)pause();
    else timer=requestAnimationFrame(draw);
  };
  run.textContent='Pause';
  draw(start);
};
if(edit){
  const buttons=[...root.querySelectorAll('[data-wording]')];
  const undo=find('[data-undo-words]');
  const crew=find('[data-ask-transition]');
  const feedback=find('[data-opening-feedback]');
  let waiting=false,saved=false;
  form.onsubmit=async event=>{
    event.preventDefault();
    if(waiting||!custom)return;
    const body=new URLSearchParams(new FormData(form));
    const target=new URL('../'+body.get('id'),form.action).pathname+'#review';
    waiting=form.inert=true;
    feedback.textContent='Saving your line…';
    try{
      const response=await fetch(form.action,{method:'POST',body,headers:{Accept:'application/json'},redirect:'error'});
      const data=await response.json();
      if(!response.ok){
        feedback.textContent=(response.status===409?'Check the latest scenes and approvals in a new tab.':
          response.status===401?'Sign in again in a new tab.':data.error||'Check your opening.')+' Your line is still here.';
        return;
      }
      if(response.status!==201||data.location!==target||edit.value!==body.get('opening'))throw new Error('Unconfirmed proposal.');
      saved=true;
      location.assign(target);
    }catch{
      saved=false;
      feedback.textContent='The save was not confirmed. Your line is still here. Check saved scenes before trying again.';
    }finally{waiting=form.inert=false}
  };
  window.addEventListener('pageshow',()=>{saved=false});
  window.addEventListener('beforeunload',event=>{
    if(!saved&&edit.value.trim()!==b.opening){
      event.preventDefault();
      event.returnValue=true;
    }
  });
  let previous;
  function compare(mine,fromButton=false){
    const value=edit.value.trim(),different=value!==b.opening&&!!value;
    crew.target=different?'_blank':'_self';
    crew.rel='noopener';
    find('[data-reviewed-only]').hidden=!different;
    custom=mine&&different;
    for(const button of buttons){
      const draft=button.dataset.wording==='draft';
      button.setAttribute('aria-pressed',String(custom===draft));
      if(draft)button.disabled=!different;
    }
    form.querySelector('[type="submit"]').disabled=!custom;
    const advice=cueAdvice({opening:value},'opening');
    const long=value.split(/\s+/u).length>b.reveal/fps*3.6;
    find('[data-reading]').textContent=custom?advice||(long?'Read it aloud. Can you finish before the clue?':'Your line is only in this preview.'):
      different?'Your line is still in the box. Select My line to keep it.':'Edit the opening to compare your version.';
    jump(0,fromButton);
  }
  for(const button of buttons)button.onclick=()=>compare(button.dataset.wording==='draft',true);
  edit.oninput=()=>{undo.hidden=true;feedback.textContent='';compare(true)};
  for(const tryWords of root.querySelectorAll('[data-try-line]')){
    const note=tryWords.closest('[data-scene-note]'),box=note.querySelector('[data-suggested-opening]');
    const help=note.querySelector('[data-try-help]');
    tryWords.hidden=false;
    tryWords.onclick=()=>{
      if(waiting)return;
      const {value,selectionStart:start,selectionEnd:end}=box;
      const words=(end>start?value.slice(start,end):value).trim();
      if(!words||words.length>edit.maxLength||!words.isWellFormed()){
        help.textContent='Select between 1 and '+edit.maxLength+' characters from the reply.';
        box.focus();
        return;
      }
      help.textContent='';
      if(edit.value!==words){
        previous=edit.value;
        edit.value=words;
        undo.hidden=false;
      }
      compare(true,true);
      find('[data-wording="approved"]').focus({preventScroll:true});
    };
  }
  undo.onclick=()=>{
    if(undo.hidden)return;
    edit.value=previous;
    undo.hidden=true;
    compare(true,true);
    find('[data-wording="approved"]').focus({preventScroll:true});
  };
  find('[data-line-picker]').hidden=false;
  compare(false);
}
for(const test of root.querySelectorAll('[data-transition-check]')){
  test.hidden=false;
  test.onclick=()=>{
    const check=test.dataset.transitionCheck;
    if(check==='read'){
      pause();
      find('.st-paper').focus();
      return;
    }
    jump(check==='skip'?b.handoff:first);
    if(check==='play')run.click();
    (check==='play'?run:find('[data-see="skip"]')).focus({preventScroll:true});
    find('[data-transition-screen]').scrollIntoView({block:'start'});
  };
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause(true)});
root.closest('main')?.addEventListener('gamebrain:guide',()=>pause(true));
find('[data-st-controls]').hidden=false;
jump(-1);
root.dataset.ready='';
