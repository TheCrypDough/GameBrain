import {matchVoice} from '../match-voice.mjs';
import {replies,response,singleLine} from './replies.mjs';

const roles=['keeper','ally'];
const lineLabel=n=>n+(n===1?' reply':' replies');
const node=(name,text)=>{
  const el=document.createElement(name);el.textContent=text;
  return el;
};
function scriptRow(key,who,line,hint,checked,disabled){
  const label=node('label',''),pick=document.createElement('input');
  label.className='qr-cast-line';
  pick.type='checkbox';pick.value=key;pick.checked=checked;pick.disabled=!!disabled;
  const text=node('span','');
  text.dir='auto';
  text.append(node('small',who+' · '+replies[key][1]),node('span',line));
  if(hint)text.append(node('em',hint));
  label.append(pick,text);
  return label;
}

export function castRoom(desk){
  const {root,q,game,pause,monitor,feedback,has}=desk;
  const el=key=>q('cast-'+key);
  const room=el('room'),setup=el('setup'),results=el('results'),listen=el('listen'),recent=el('recent');
  const start=el('start'),keep=el('keep'),mission=el('mission'),all=el('all'),note=el('note');
  const trigger=q('company'),base=root.dataset.project,level=JSON.parse(root.dataset.lvGame).previous;
  const url=base+'/levels/'+level+'?castReplies=';
  const refreshCasting=matchVoice(el('select').querySelector('.qr-cast-parts'),base,()=>roles.map((role,i)=>({
    label:game[role]+' · '+(i?'Ally':'Keeper'),voice:el(role),pace:el(role+'-pace')
  })));
  const line=key=>response(game,key).words.trim();
  const offers=()=>Object.keys(replies).filter(key=>key!=='welcome'||game.favor===1);
  const signature=()=>JSON.stringify(offers().map(key=>[key,game[replies[key][0]],line(key),singleLine(game,key)]));
  const saved=signature();
  const unchanged=()=>saved===signature();
  const selected=list=>[...list.querySelectorAll('input:checked:not(:disabled)')].map(box=>box.value);
  const message=text=>{note.textContent=text;};
  let info,busy=false,id,reading,requestId,previous,chain=false;
  const tab=review=>{
    setup.hidden=review;listen.hidden=!review;
    el('new').setAttribute('aria-pressed',String(!review));
    el('history').setAttribute('aria-pressed',String(review));
    room.scrollTop=0;
  };
  const checked=()=>{
    const keys=selected(results);
    return reading?.readings.filter(r=>r.job&&keys.includes(r.key))??[];
  };
  function update(){
    const keys=selected(el('script'));
    start.disabled=busy||!keys.length||!unchanged();
    start.textContent=(info?.scope?.mode==='yolo'?'Record ':'Prepare ')+lineLabel(keys.length);
    const rows=checked();
    const time=rows.reduce((n,row)=>n+row.ms,0);
    const left=desk.remaining(rows.map(row=>row.key))/192;
    const over=time>left+rows.length;
    keep.disabled=busy||!rows.length||over||!unchanged();
    keep.textContent='Pin & use '+lineLabel(rows.length);
    el('time').textContent=over?'Over by '+((time-left)/1000).toFixed(2)+' s · Trim a line or select fewer':
      (time/1000).toFixed(2)+' s selected · '+(Math.max(0,left-time)/1000).toFixed(2)+' s left';
  }
  const players=()=>[...results.querySelectorAll('audio')];
  function halt(except){
    if(!except){chain=false;all.textContent='Play all';}
    for(const audio of players())if(audio!==except)audio.pause();
  }
  async function run(job){
    if(busy)return;
    busy=true;halt();message('');
    listen.inert=setup.inert=true;
    for(const k of ['new','history','refresh','close'])el(k).disabled=true;
    try{await job();}
    catch(e){message(e.message);room.scrollTop=0;}
    finally{
      busy=false;listen.inert=setup.inert=false;
      for(const k of ['new','history','refresh','close'])el(k).disabled=false;
      update();
    }
  }
  async function ask(action,data){
    const res=await fetch(url+encodeURIComponent(action),{redirect:'error',headers:{accept:'application/json'},
      ...(data&&{method:'POST',body:new URLSearchParams({data:JSON.stringify(data)})})});
    if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Reopen Studio to check access.');
    const value=await res.json();
    if(!res.ok)throw Error(value.error||'Reopen these takes in the quest cast.');
    return value;
  }
  function selectScript(){
    const script=el('script');
    script.replaceChildren();
    for(const key of offers()){
      const isShared=singleLine(game,key);
      const hint=!isShared?'Write one invitation for both prices to record it.':has(key)?'Already voiced':'';
      script.append(scriptRow(key,game[replies[key][0]],line(key),hint,!has(key)&&isShared,!isShared));
    }
  }
  function configure(){
    for(const [i,role] of roles.entries()){
      el(role+'-name').textContent=game[role]+' · '+(i?'Ally':'Keeper');
      const menu=el(role),old=menu.value;
      const providers=new Set(info.choices.map(v=>v.id.split(':')[0]));
      menu.replaceChildren(...info.choices.map(v=>new Option(providers.size===1?v.label.split(' · ')[0]:v.label,v.id)));
      if(info.choices.some(v=>v.id===old))menu.value=old;
      else if(i&&menu.length>1)menu.selectedIndex=1;
    }
    refreshCasting();
    el('select').hidden=!info.storage||!info.scope||!info.choices.length||!unchanged();
    const auto=info.scope?.mode==='yolo';
    el('access').textContent=!unchanged()?'Save your dialogue changes to direct this cast.':
      !info.storage?'Enable the Library and local preview storage on the Studio host.':
      !info.choices.length?'Start Studio with Kokoro or eSpeak NG and FFmpeg to record locally.':
      !info.scope?'Allow Render for the Voice and Narration Specialist in this project.':
      !info.dispatch?'Dispatch is off. New recording missions will wait.':
      auto?'Automatic mode · The local voice specialist starts when you press Record.':
      'Choose the lines. Approve one mission before the local voice specialist starts.';
    if(!el('script').childElementCount)selectScript();
    recent.replaceChildren();
    if(id&&!info.recent.some(row=>row.id===id))recent.add(new Option('Opened reading',id));
    for(const [i,row] of info.recent.entries())recent.add(new Option((i+1)+' · '+row.title+' · '+row.state,row.id));
    if(id)recent.value=id;
  }
  function choose(key){
    q('cue').value=key;q('cue').dispatchEvent(new Event('change'));
  }
  async function apply(trim){
    if(!unchanged())throw Error('The script changed. Return to the original quest to use this reading.');
    const rows=trim?[trim]:checked();
    if(!rows.length)return;
    message('Pinning selected recordings in the Library…');
    const picks=rows.map(({key,job})=>({key,job}));
    const result=await ask(trim?'trim':'keep',{id:reading.id,picks});
    if(!unchanged())throw Error('Recorded in the Library. The words changed, so no voices were assigned.');
    if(trim){
      room.close();choose(trim.key);
      q('library').dataset.reading=result.version;q('library').click();
      return;
    }
    if(!await desk.place(result.lines,unchanged))
      throw Error('Pinned in the Library. Check the 30 second sound budget and your dialogue. No voices were assigned.');
    room.close();choose(rows[0].key);
    feedback('Assigned '+lineLabel(rows.length)+'. Listen or play a turn, then save this quest.');
    q('audition').focus();
  }
  async function review(){
    const choices=new Map();
    if(reading?.id===recent.value)for(const box of results.querySelectorAll('input:not(:disabled)'))choices.set(box.value,box.checked);
    reading=null;results.replaceChildren();mission.hidden=all.hidden=el('use').hidden=true;
    el('progress').textContent='';
    id=recent.value;
    if(!id){message('Choose Direct to start your first reading.');return;}
    mission.href=base+'/missions/'+id;mission.hidden=false;
    reading=await ask(id);
    const rows=reading.readings,done=rows.filter(r=>r.job).length;
    const ready=done>0;
    el('progress').textContent=done+' of '+rows.length+' ready. '+(!ready?
      'Open the mission to check approval and progress, then refresh here.':!unchanged()?
      'Listen only. The draft has different words or speakers.':
      'Select the readings to pin in the Library and try in your draft. Existing voices start unchecked.');
    all.hidden=!ready;el('use').hidden=!ready||!unchanged();
    for(const row of rows){
      const {key,job,who,line,ms}=row,exists=has(key);
      const block=!job||!unchanged()||ms>30000;
      const section=node('section','');
      section.dataset.performance=key;
      const summary=row.voice+' · '+row.pace+' · '+(job?(ms/1000).toFixed(2)+' s':row.state);
      const field=scriptRow(key,who,line,summary+(ms>30000?' · Trim first':exists?' · Replaces a voice':''),!block&&(choices.get(key)??!exists),block);
      section.append(field);results.append(section);
      if(!job)continue;
      const audio=document.createElement('audio');
      audio.controls=true;audio.preload='metadata';
      audio.src=base+'/content/voice/'+job+'/preview';
      audio.setAttribute('aria-label','Play '+who+' · '+replies[key][1]);
      audio.onplay=()=>{
        if(chain&&chain!==audio){chain=false;all.textContent='Play all';}
        halt(audio);
      };
      audio.onended=()=>{if(chain===audio)void play(players()[players().indexOf(audio)+1]);};
      audio.onpause=()=>{if(chain===audio&&!audio.ended)halt();};
      const actions=node('div','');actions.className='qr-cast-audio';actions.append(audio);
      const cut=node('button','Pin & trim');
      cut.type='button';cut.disabled=!unchanged();cut.onclick=()=>run(()=>apply(row));
      actions.append(cut);section.append(actions);
    }
  }
  async function play(audio){
    halt();
    if(!audio||!room.open)return;
    chain=audio;all.textContent='Stop';
    audio.currentTime=0;
    try{await audio.play();}
    catch{if(chain===audio){halt();message('Try each play control to check the readings.');}}
  }
  async function load(reviewing){
    message('Finding local voices…');
    info=await ask('voices');message('');configure();tab(reviewing);
    if(reviewing)await review();
  }
  start.onclick=()=>run(async()=>{
    if(start.disabled)return;
    const keys=selected(el('script'));
    const cast=[...new Set(keys.map(k=>replies[k][0]))];
    const parts=Object.fromEntries(cast.map(r=>[r,{id:el(r).value,pace:el(r+'-pace').value}]));
    const body={keys,parts,scopeId:info.scope.id},stamp=JSON.stringify(body);
    if(previous!==stamp){requestId=crypto.randomUUID();previous=stamp;}
    const next=await ask('start',{...body,requestId});
    id=next.id;
    await load(true);
  });
  el('none').onclick=()=>{
    for(const box of el('script').querySelectorAll('input'))box.checked=false;
    update();
  };
  el('missing').onclick=()=>{selectScript();update();};
  el('script').onchange=results.onchange=update;
  el('refresh').onclick=()=>run(()=>load(!listen.hidden));
  el('new').onclick=()=>run(()=>{if(!info)return load(false);tab(false);});
  el('history').onclick=()=>run(()=>load(true));
  recent.onchange=()=>run(review);
  all.onclick=()=>chain?halt():play(players()[0]);
  keep.onclick=()=>run(()=>apply());
  el('close').onclick=()=>room.close();
  room.oncancel=e=>{if(busy)e.preventDefault();};
  room.onclose=()=>halt();
  document.addEventListener('visibilitychange',()=>{if(document.hidden)halt();});
  window.addEventListener('pagehide',()=>halt());
  function open(reviewing){
    pause();monitor.stop();
    el('script').replaceChildren();results.replaceChildren();
    reading=info=null;listen.hidden=setup.hidden=true;
    room.showModal();
    return run(()=>load(reviewing));
  }
  trigger.onclick=()=>open(false);
  const target=location.hash.match(/^#cast\/([a-f0-9-]{36})$/u);
  if(target){
    id=target[1];
    queueMicrotask(()=>{q('direct').open=true;void open(true);});
  }
}
