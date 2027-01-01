import {move,playEvents,screening} from '../levels/film.mjs';
import {replay,restore,checkpoint,goals,plan,tips,rooms,stamp,finish} from './rules.mjs';
import {stage} from './scene.mjs';

export function household(root,d){
  const el=key=>root.querySelector('[data-life-'+key+']');
  const fields=[...root.querySelectorAll('[data-life-action]')];
  const canvas=root.querySelector('[data-ac-canvas]');
  const fallback=()=>{
    el('graphics').hidden=false;
    el('graphics').textContent='3D view unavailable. Play with the activity controls or enable WebGL 2 and reload.';
    canvas.hidden=true;
  };
  let model;
  try{model=stage(canvas);}catch{fallback();}
  let log=[],forward=[],run=replay(d,log),timer=null,reading=false;
  function show(before){
    if(!model||canvas.hidden)return;
    try{model.show(d,run,el('view').value,before);}
    catch{model.dispose();model=null;fallback();}
  }
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();pause();fallback();});
  canvas.addEventListener('webglcontextrestored',()=>{
    if(!model)return;
    canvas.hidden=false;el('graphics').hidden=true;show();
  });
  const actions=()=>fields.map(f=>f.value);
  const previous=()=>Math.max(0,Math.floor((log.length-1)/d.interval)*d.interval);
  function explain(){
    const {hours}=plan(d,run,actions());
    for(const [i,person] of run.people.entries()){
      const card=fields[i].closest('article');
      const set=(key,text)=>{card.querySelector('[data-life-'+key+']').textContent=text;};
      set('name',i?d.nameB:d.nameA);set('job',person.job);
      for(const [key,label] of [['food','Food'],['energy','Energy']]){
        set(key,label+' '+person[key]+'/6');
        card.querySelector('[data-life-bar="'+key+'"]').value=person[key];
      }
      const {act,why,delay}=hours[i];
      const note=delay?delay+'. Switch to '+act+'.':why+' · '+act+'.';
      set('why',run.hour===finish?'Day ended':note+' '+tips[act]);
      fields[i].disabled=run.hour===finish;
    }
  }
  function update(before){
    const over=run.hour===finish;
    const status=run.status==='complete'?'Order complete.':over?'Review your day.':'';
    const last=run.events.at(-1);
    el('hour').textContent=stamp(run.hour);
    el('time').value=run.hour-8;
    el('stock').textContent='Supplies '+run.stock;
    el('trust').textContent='Trust '+run.trust+'/6';
    el('items').textContent='Made '+run.made+'/'+d.goal;
    el('step').disabled=el('run').disabled=over;
    el('back').disabled=el('rewind').disabled=el('reset').disabled=!log.length;
    el('again').disabled=!forward.length;
    el('rewind').textContent='Return to '+stamp(8+previous());
    el('place').textContent=run.people.map((p,i)=>(i?d.nameB:d.nameA)+' · '+rooms[p.where]).join('   /   ');
    el('meet').textContent=over?'End of day':run.meet?'Meet at '+stamp(run.meet):run.met?'Appointment kept':'Meet before 20:00';
    el('closed').textContent=d.outage==='None'?'All rooms open':'Closure · '+d.outage;
    const summary=row=>stamp(row.hour)+' · '+d.nameA+' chose '+row.hours[0].act+' · '+d.nameB+' chose '+row.hours[1].act;
    const describe=row=>[summary(row),...row.lines].join(' ');
    el('news').textContent=last?[status,describe(last)].join(' ').trim():'Direct either person or let both choose. Finish the order together by 20:00.';
    el('goals').replaceChildren(...goals(d,run).map(([met,label])=>{
      const item=document.createElement('span');
      item.classList.toggle('lf-met',met);
      item.textContent=(met?'✓ ':'○ ')+label;
      return item;
    }));
    el('log').replaceChildren(...run.events.slice().reverse().map(row=>{
      const line=document.createElement('li');line.textContent=describe(row);
      return line;
    }));
    explain();show(before);
  }
  function pause(){
    clearInterval(timer);timer=null;el('run').textContent='Run day';
  }
  function refresh(before){
    run=replay(d,log);
    for(const item of fields)item.value='Auto';
    if(run.hour===finish)pause();
    update(before);
  }
  function advance(){
    if(reading||run.hour===finish||root.inert||screening())return;
    const before=run;
    log.push(actions());forward=[];
    el('note').textContent='';
    refresh(before);
    move('Advance one hour',stamp(run.hour));
    const events=[];
    if(log.length===1)events.push('morning');
    if(!before.made&&run.made)events.push('made');
    if(run.met>before.met)events.push('met');
    if(run.missed>before.missed)events.push('missed');
    if(run.hour===finish)events.push('evening');
    if(!events.length)return;
    // Keep a full interval after the final clip. A pause from a blur,
    // hidden tab or other interruption still wins.
    const current=timer;
    if(playEvents(events,()=>{
      if(!current||current!==timer)return;
      if(document.hidden||!document.hasFocus())pause();
      else timer=setInterval(advance,1930);
    })&&current)clearInterval(current);
  }
  for(const field of fields){
    field.onfocus=pause;field.onchange=()=>{pause();explain();};
  }
  el('view').onchange=()=>show();
  el('step').onclick=()=>{pause();advance();};
  el('run').onclick=()=>{
    if(timer){pause();return;}
    if(reading)return;
    timer=setInterval(advance,1930);
    el('run').textContent='Pause day';
    advance();
  };
  function rewind(n){
    pause();
    while(log.length>n)forward.push(log.pop());
    refresh();
  }
  el('rewind').onclick=()=>rewind(previous());
  el('back').onclick=()=>rewind(Math.max(0,log.length-1));
  el('again').onclick=()=>{
    pause();
    if(forward.length)log.push(forward.pop());
    refresh();
  };
  el('reset').onclick=()=>rewind(0);
  el('save').onclick=()=>{
    pause();
    try{
      const bytes=JSON.stringify(checkpoint(d,log),null,2);
      const url=URL.createObjectURL(new Blob([bytes],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='GameBrain-day-'+run.hour+'.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),10000);
      el('note').textContent='Progress file prepared through '+stamp(run.hour)+'.';
    }catch(e){el('note').textContent=e.message;}
  };
  el('open').onclick=()=>{pause();el('save-file').click();};
  el('save-file').onchange=async event=>{
    const file=event.target.files[0];
    if(!file||reading)return;
    event.target.value='';reading=true;pause();root.inert=true;
    try{
      if(file.size>16384)throw new Error('Choose a play save up to 16 KiB.');
      let raw;
      try{raw=JSON.parse(await file.text());}catch{throw new Error('Choose a household play save.');}
      const next=restore(d,raw);
      log=next;forward=[];
      refresh();
      el('note').textContent='Resumed at '+stamp(run.hour)+' with both schedules restored.';
    }catch(e){el('note').textContent=e.message+' Your day is unchanged.';}
    finally{reading=false;root.inert=false;}
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  window.addEventListener('pagehide',event=>{pause();if(!event.persisted)model?.dispose();});
  window.addEventListener('blur',pause);
  root.closest('main')?.addEventListener('gamebrain:guide',pause);
  update();
  function readout(){
    return log.length?['Playtest',stamp(run.hour)+', supplies '+run.stock+
      ', trust '+run.trust+'/6, made '+run.made+'/'+d.goal]:null;
  }
  return {pause,readout,photograph:take=>model?.photograph(take),moves:()=>log.slice(),resume(moves){
    replay(d,moves);
    log=moves;forward=[];refresh();
    el('note').textContent='Continued at '+stamp(run.hour)+'. Save progress to keep this playthrough.';
  },revise(){
    pause();refresh();
    el('note').textContent=log.length?'Replayed your choices with these rules.':'';
  }};
}
