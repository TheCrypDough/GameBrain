import {player} from './play.mjs';
import {illustrate} from './scene.mjs';
import {replayEvidence} from './evidence.mjs';
import {summary} from './summary.mjs';

function timeline(root,game,get,change){
  const simulate=player(game),at=get('at'),prev=get('prev'),next=get('next'),play=get('play');
  let events=[],timer,step=0;
  const stop=()=>{
    clearInterval(timer);
    timer=null;
    if(play)play.textContent='Watch from start';
  };
  function show(index,continuous=false){
    if(!continuous||index>=events.length)stop();
    step=Math.min(events.length,Math.max(0,index));
    const prefix=events.slice(0,step);
    const state=simulate(prefix);
    at.value=step;
    at.setAttribute('aria-valuetext','Move '+step+' of '+events.length);
    prev.disabled=!step;
    next.disabled=step===events.length;
    get('count').value=step+' / '+events.length;
    get('still').replaceChildren(illustrate(game,state));
    const isUndo=prefix.at(-1)==='undo';
    get('observation').textContent=[step?'Move '+step:'Start',state.trace==='Start'?state.heading:
      (isUndo?'Undo → ':'')+state.trace,state.measure,state.signal&&state.heading].filter(Boolean).join(' · ');
    change(state,prefix);
  }
  prev.onclick=()=>show(step-1);
  next.onclick=()=>show(step+1);
  at.oninput=()=>show(Number(at.value));
  if(play){
    play.onclick=()=>{
      if(timer)return stop();
      show(0);
      play.textContent='Pause';
      timer=setInterval(()=>show(step+1,true),1050);
    };
    get('end').onclick=()=>show(events.length);
    window.addEventListener('pagehide',stop);
  }
  return fresh=>{
    events=[...fresh];
    at.max=events.length;
    at.disabled=!events.length;
    if(play)get('end').disabled=play.disabled=!events.length;
    show(events.length);
  };
}

function invite(root){
  const {game,options,briefLimit}=JSON.parse(root.dataset.rnInvite);
  const get=k=>root.querySelector(`[data-rn="${k}"]`);
  const pin=get('pin'),save=get('save'),panel=get('panel'),question=get('question'),recipient=get('recipient');
  const notice=get('notice');
  let live=[],pinned=[],prefix=[],snapshot,packet,retry,busy=false,confirmed=false;
  function current(){
    get('latest').textContent=panel.hidden?'Hold a private copy at move '+live.length+'.':
      JSON.stringify(live)!==JSON.stringify(pinned)?'Your play has changed. The held replay stays here until you replace it.':'You can continue playing without changing this review.';
    pin.textContent=panel.hidden?'Hold this move':'Use current play · '+live.length;
    pin.disabled=busy||(!panel.hidden&&JSON.stringify(live)===JSON.stringify(pinned));
  }
  function preview(){
    notice.textContent='';
    packet=null;
    save.disabled=true;
    const selected=options.find(item=>item.id===recipient.value);
    const crew=get('crew');
    crew.replaceChildren();
    if(selected.crew){
      const people=document.createElement('p');
      people.textContent=selected.crew.join(' · ');
      const handoffs=document.createElement('details');
      const title=document.createElement('summary');
      title.textContent='Handoffs';
      handoffs.append(title);
      for(const row of selected.chain){
        const p=document.createElement('p');
        p.textContent=row.name+' receives '+row.from.join(', ');
        handoffs.append(p);
      }
      crew.append(people,handoffs);
    }
    const text=get('brief'),extra=get('omitted');
    text.textContent=extra.textContent='';
    get('fixed').hidden=true;
    try{
      const result=summary(game,snapshot,prefix,question.value,briefLimit);
      const {brief,shorter,omitted}=result;
      text.textContent=brief;
      extra.textContent=[shorter&&'Setup omitted from the message.',omitted&&'Earlier moves omitted from the message · '+omitted].filter(Boolean).join(' ');
      const available=replayEvidence(game,snapshot,prefix,selected,brief);
      get('fixed').hidden=!available.length;
      const fixed=get('keep').checked?available:[];
      get('fields').replaceChildren(...fixed.map(([id,field,value])=>{
        const ref=selected.slots.find(o=>o.id===id&&o.field===field);
        const p=document.createElement('p'),b=document.createElement('strong');
        b.textContent=ref.name+' · '+ref.label;
        p.append(b,document.createElement('br'),value);
        return p;
      }));
      packet={recipient:recipient.value,events:prefix,brief,question:question.value,fixed};
      save.disabled=false;
    }catch(error){notice.textContent=error.message;}
  }
  const display=timeline(root,game,get,(state,events)=>{snapshot=state;prefix=events;preview();});
  const play=root.closest('.rp-page').querySelector('[data-gb-play]');
  play.addEventListener('gamebrain:trial',event=>{
    live=[...event.detail.events];
    current();
  });
  recipient.onchange=preview;
  get('keep').onchange=preview;
  question.oninput=preview;
  pin.onclick=()=>{
    if(busy)return;
    pinned=[...live];
    panel.hidden=false;
    display(pinned);
    current();
    (pinned.length?get('at'):recipient).focus();
  };
  get('cancel').onclick=()=>{
    panel.hidden=true;
    current();
    pin.focus();
  };
  function saving(value){
    busy=value;panel.disabled=value;current();
  }
  save.onclick=async()=>{
    if(busy||!packet)return;
    const text=JSON.stringify(packet);
    if(retry?.text!==text)retry={text,request:crypto.randomUUID()};
    const {request}=retry;
    saving(true);
    notice.textContent='Saving a private assignment…';
    try{
      const path=root.dataset.path;
      const response=await fetch(path+'/play-review',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
        body:new URLSearchParams({data:JSON.stringify({...packet,request})}),headers:{Accept:'application/json'}});
      const receipt=await response.json();
      if(!response.ok)throw new Error(typeof receipt?.error==='string'?receipt.error:'Recheck this briefing and try again.');
      if(receipt?.request!==request||typeof receipt.id!=='string'||path.endsWith('/'+receipt.id)||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(receipt.id))throw new Error('Could not confirm this save. Retry unchanged.');
      confirmed=true;
      location.assign(path.slice(0,-36)+receipt.id);
    }catch(error){
      confirmed=false;
      saving(false);
      notice.textContent=error instanceof TypeError||error.name==='TimeoutError'||error.name==='SyntaxError'?
        'Could not confirm the save. Try again with the same moves.':error.message;
      save.focus({preventScroll:true});
    }
  };
  window.addEventListener('beforeunload',event=>{
    if(!confirmed&&!panel.hidden){event.preventDefault();event.returnValue=true;}
  });
  window.addEventListener('pageshow',event=>{if(event.persisted){confirmed=false;saving(false);notice.textContent='';}});
  current();
}

const form=document.querySelector('[data-rn-invite]');
if(form)invite(form);
const root=document.querySelector('[data-rn-replay]');
if(root){
  const {game,events}=JSON.parse(root.dataset.rnReplay);
  timeline(root,game,k=>root.querySelector(`[data-rn="${k}"]`),()=>{})(events);
}
