// The opening examples belong to the page. They never become a post by
// choosing a format, switching teams or refreshing the feed.
export function openingDraft(root,form,report){
  const prompt=root.querySelector('[data-empty]');
  const preview=form.querySelector('[data-post-preview]');
  if(!prompt||!preview)return;
  const box=form.elements.brief,targets=form.querySelector('.lc-targets');
  const opening=()=>prompt.querySelector('[data-opening]');
  const original=box.placeholder;
  let format;
  function show(next){
    const section=opening();
    const active=!prompt.hidden&&section;
    if(active){
      format=next||format||section.dataset.opening;
      for(const tab of section.querySelectorAll('[data-format]'))
        tab.setAttribute('aria-pressed',String(tab.dataset.format===format));
      for(const sample of section.querySelectorAll('[data-example]'))sample.hidden=sample.dataset.example!==format;
    }
    preview.hidden=!active||format==='story';
    preview.dataset.postPreview=format==='game'?'game':'film';
    preview.textContent=format==='game'?'Post & play':'Post & stage';
    box.placeholder=active?'Write a first line or edit the example…':original;
  }
  function focus(){
    box.focus({preventScroll:true});
    form.scrollIntoView({block:'center',inline:'nearest'});
  }
  prompt.addEventListener('click',event=>{
    const tab=event.target.closest('[data-format]');
    if(tab)return show(tab.dataset.format);
    const edit=event.target.closest('[data-use-example]');
    if(!edit&&!event.target.closest('[data-write]'))return;
    if(box.disabled||box.readOnly)return;
    if(edit){
      if(box.value||!targets.hidden){
        report('Your draft and recipients are unchanged. Clear both to start with an example.');
      }else{
        box.value=opening().querySelector('[data-example]:not([hidden]) p').textContent;
        box.dispatchEvent(new Event('input',{bubbles:true}));
        box.setSelectionRange(box.value.length,box.value.length);
        report('Example copied. Edit it before posting or start over with your own words.');
      }
    }
    focus();
  });
  show();
  return {
    show,
    canPost(fields){
      return !preview.hidden&&!prompt.hidden&&!!opening()&&targets.hidden&&
        [...fields.keys()].every(key=>key==='id'||key==='brief');
    },
    rehearse(id,type){
      // A second window can upload a revision or post a different brief
      // while the save is in flight. Never open somebody else's rehearsal.
      if(prompt.hidden||document.hidden||!targets.hidden||box.value||
          document.activeElement!==document.body&&!form.contains(document.activeElement))return false;
      const group=prompt.querySelector('[data-first-source]');
      const action=group?.querySelector('[data-rehearse="'+type+'"]');
      if(!action||group.dataset.firstSource!==id)return false;
      action.click();
      return true;
    }
  };
}

// A retry starts at the choice. Keep it separate from watching the film
// or taking control early. Only a completed outcome earns a check.
function choiceRecord(section,settings){
  const entries=['Watched','Took control early','Retried at the choice'];
  const routes=['after watching','after skipping','on a retry'];
  const sides=['left','right'],done=new Set();
  const table=section.querySelector('table');
  const hint=section.querySelector('[data-path-hint]');
  const stamp=(side,entry)=>side+'-'+entry;
  const has=(side,index)=>done.has(stamp(side,entries[index]));
  function render(){
    sides.forEach((side,i)=>{
      const row=table.tBodies[0].rows[i];
      row.cells[0].textContent=settings[side].label;
      for(let j=0;j<entries.length;j++){
        const cell=row.cells[j+1],hit=has(side,j);
        cell.textContent=hit?'Yes':'–';
        cell.dataset.tried=String(hit);
        cell.setAttribute('aria-label',hit?'Completed':'Not tried');
      }
    });
    const both=sides.every(side=>has(side,0)&&has(side,1));
    hint.textContent=both?'All four runs complete. Is the decision clear even without the opening?':
      done.size?'Restart and try the same action with Play and Take control. A retry starts at the decision.':
        'Watch with Play or skip with Take control. Finish an action to mark it here.';
  }
  render();
  return {
    mark({entry,finished,chosen}){
      if(!finished||!sides.includes(chosen)||!entries.includes(entry))return;
      done.add(stamp(chosen,entry));
      render();
    },
    summary(){
      return sides.map(side=>{
        const checked=routes.filter((_,i)=>has(side,i));
        return settings[side].label+' → '+settings[side].reply+(checked.length?' Completed '+checked.join(', ')+'.':' Still untried.');
      }).join('\n');
    }
  };
}

// A rehearsal stays next to chat. Load the 3D renderer only on request
// and tear it down if the creator switches briefs during an import.
export function firstRehearsal(root,base,prepare){
  const desk=root.querySelector('[data-first-desk]');
  if(!desk)return;
  const prompt=root.querySelector('[data-empty]'),wait=prompt.parentElement;
  const source=()=>prompt.querySelector('[data-first-source]')?.dataset.firstSource;
  const el=selector=>desk.querySelector(selector);
  const back=el('[data-brief-back]'),editor=el('[data-open-editor]'),status=el('[role=status]');
  const ask=el('[data-consult]');
  const toggle=el('[data-toggle-choice]'),stage=el('[data-choice-stage]'),table=el('[data-choice-checks]');
  const view=el('[data-first-view]'),genre=el('[data-pick-level]'),tip=el('.lc-first-tip');
  const controls=el('[data-first-play]'),play=controls.querySelector('button');
  const seek=controls.querySelector('input'),time=controls.querySelector('output');
  let session,picture,animation,projected;
  const passage=el('[data-take-words]'),words=passage.querySelector('textarea');
  const excerpt=passage.querySelector('blockquote');
  function part(range){
    const {start,end}=range;
    projected.token=projected.id+'.'+start+'.'+end;
    words.value=prompt.querySelector('.lc-excerpt').textContent;
    words.setSelectionRange(start,end);
    const whole=start===0&&end===words.value.length;
    passage.querySelector('summary').textContent=whole?'Using the whole brief':'Using part of the brief';
    excerpt.textContent=words.value.slice(start,end);
    el('[data-use-all]').disabled=whole;
    passage.hidden=false;
  }
  function select(all){
    if(!projected||passage.hidden)return;
    const start=all?0:words.selectionStart,end=all?words.value.length:words.selectionEnd;
    if(!words.value.slice(start,end).trim()){
      status.textContent='Highlight some words from the brief first.';
      return words.focus();
    }
    open(projected.type,projected.choice,projected.id+'.'+start+'.'+end);
  }
  el('[data-use-part]').onclick=()=>select(false);
  el('[data-use-all]').onclick=()=>select(true);
  function pause(){
    cancelAnimationFrame(animation);
    animation=null;
    play.textContent='Play';
  }
  function release(){
    session?.abort();
    session=null;
    pause();
    picture?.close();
    picture=null;
    play.disabled=seek.disabled=toggle.disabled=false;
    toggle.hidden=true;
    toggle.onclick=seek.oninput=play.onclick=null;
    view.replaceChildren();
    controls.hidden=editor.hidden=ask.hidden=true;
    ask.onclick=null;
    editor.removeAttribute('href');
    tip.textContent='';
    passage.hidden=true;
    passage.open=false;
    words.value=excerpt.textContent='';
  }
  function close(focus){
    release();
    desk.hidden=true;
    wait.hidden=false;
    if(focus)(prompt.querySelector('[data-rehearse="'+projected?.type+'"]')||prompt).focus();
    projected=null;
  }
  function offer(info,title,describe,choice){
    const draft=prepare?.();
    if(!draft)return;
    const rehearsal=projected,active=session;
    const kind=rehearsal.type;
    ask.textContent=title;
    ask.hidden=false;
    const caption=tip.textContent;
    ask.onclick=function request(){
      pause();
      choice?.pause();
      const settings=describe();
      const valid=()=>active===session&&ask.onclick===request&&source()===rehearsal.id&&settings===describe();
      const sourceText=settings+(choice?
        '\nYou have the settings and completion checks only. Name a clue to test after Skip and one change to compare.':
        '\nYou have settings only, with no footage or play log. Explain why and how I can compare the change.');
      const key=rehearsal.token+'/'+kind+'/'+(choice?.at??(kind==='film'?Number(seek.value)-1:info.genre));
      const shown=draft({key,source:sourceText,teams:info.teams,title,valid,notes:choice?.notes});
      tip.textContent=shown===false?'Finish the current chat draft or check team permissions first. Your test is still here.':caption;
    };
  }
  function showGame(info,path){
    genre.replaceChildren(...Object.entries(info.games).map(([key,name])=>new Option(name,key)));
    genre.value=info.genre;
    genre.hidden=false;
    const frame=document.createElement('iframe');
    frame.title='Play the '+info.games[info.genre]+' starter';
    frame.setAttribute('sandbox','allow-scripts allow-pointer-lock');
    frame.setAttribute('allow',"fullscreen *; microphone 'none'; camera 'none'");
    frame.referrerPolicy='no-referrer';
    frame.allowFullscreen=true;
    frame.src=path('player',info.genre);
    view.append(frame);
    const labels=info.labels.map(item=>{
      const [name,unit,value]=item.split(' · ');
      return value?name+' '+value+' '+unit:name+' '+unit;
    });
    status.textContent=(info.matched?'From your brief':'Starter level')+
      (labels.length?' · '+labels.join(' / '):' · Default settings');
    tip.textContent=info.tryIt+' Open the editor to make changes. Play progress stays here.';
    editor.href=base+'/levels?rehearsal='+encodeURIComponent(projected.token)+'&genre='+info.genre;
    editor.textContent='Edit level ↗';
    editor.hidden=false;
    offer(info,'Ask about this level',()=>info.games[info.genre]+' rehearsal · '+(labels.join(' / ')||'Default settings')+'. '+info.tryIt);
  }
  async function showFilm(info,current){
    const [{setup},{stageTime,views,sizes,moves,heights,focusModes,lensCue,opticsAt}]=await Promise.all([import('./figure/stage-frame.mjs'),import('./figure/stage.mjs')]);
    if(current!==session)return;
    const {frames,fps,shots}=stageTime(info.plan),canvas=document.createElement('canvas');
    canvas.setAttribute('aria-label','Silent staging test with stand-ins');
    view.append(canvas);
    editor.href=base+'/film-stage?rehearsal='+encodeURIComponent(projected.token);
    editor.textContent='Edit shot ↗';
    editor.hidden=false;
    picture=setup(info,canvas,matchMedia('(max-width:600px)').matches ? .45 : .7);
    status.textContent=info.labels.join(' · ');
    tip.textContent='A silent camera test with stand-ins. In Film stage, change the cast, camera or timing before saving.';
    let frame=0;
    function draw(index){
      frame=index;
      picture(frame);
      const shot=shots.findIndex(s=>frame<s.end)+1;
      seek.value=String(frame+1);
      time.textContent='Shot '+shot+' · '+(frame+1)+' / '+frames;
      seek.setAttribute('aria-valuetext','Shot '+shot+', frame '+(frame+1)+' of '+frames);
    }
    let viewer,returnCanvas,record,lost=false;
    const choiceNotes={};
    const shotLabel=status.textContent,shotTip=tip.textContent;
    function cameraReview(){
      offer(info,'Ask about this frame',()=>{
        const {index,start}=shots.find(s=>frame<s.end),shot=info.plan.shots[index];
        return [
          'Camera rehearsal. Frame '+(frame+1)+' of '+frames+' at '+fps+' fps. Shot '+(index+1)+' starts on frame '+(start+1)+'.',
          'Zero-based offsets · scene '+frame+', shot '+(frame-start)+'.',
          info.labels.join(' · '),
          [views[shot.view],sizes[shot.size],moves[shot.move],heights[shot.height],lensCue(shot)+(shot.endLens?' ('+opticsAt(shot,frame-start).mm.toFixed(1)+' mm here)':''),focusModes[shot.focus]].join(' · ')
        ].join('\n');
      });
    }
    function leave(){
      viewer?.close();
      viewer=null;
      returnCanvas?.();
      returnCanvas=null;
      stage.replaceChildren();
      stage.hidden=table.hidden=true;
      view.hidden=false;
      delete stage.dataset.ipMode;
    }
    function restore(){
      leave();
      status.textContent=shotLabel;
      tip.textContent=shotTip;
      controls.hidden=false;
      toggle.textContent='Try a choice';
      cameraReview();
      try{draw(frame)}catch{failed()}
    }
    function failed(){
      pause();
      lost=true;
      leave();
      controls.hidden=ask.hidden=toggle.hidden=true;
      status.textContent='This device could not draw the camera test. Open Film stage on a WebGL 2 device.';
    }
    current.signal.addEventListener('abort',leave,{once:true});
    toggle.onclick=async()=>{
      if(viewer){
        restore();
        toggle.focus({preventScroll:true});
        return;
      }
      pause();
      toggle.disabled=true;
      play.disabled=seek.disabled=true;
      try{
        const [{playPicture,lendCanvas},{firstPlay}]=await Promise.all([
          import('./figure/inside-player.mjs'),import('./figure/inside-rules.mjs')]);
        if(current!==session||lost)return;
        const settings=firstPlay(info.plan);
        const handoff='Take control after frame '+(settings.at+1)+' of '+frames+' at '+fps+' fps.';
        record??=choiceRecord(table,settings);
        stage.replaceChildren(el('template[data-choice-player]').content.cloneNode(true));
        returnCanvas=lendCanvas(stage,canvas);
        view.hidden=controls.hidden=true;
        stage.hidden=table.hidden=false;
        // Both modes use one WebGL context. Only the outer rehearsal owns it.
        const renderer=Object.assign((...args)=>picture(...args),{close(){}});
        viewer=playPicture(stage,{...info,settings},renderer,null,{
          decided:side=>{
            if(side&&viewer)record.mark(viewer.observation());
            if(stage.dataset.ipMode==='move'&&stage.contains(document.activeElement)){
              const turn=stage.querySelector('[data-ip-turn]');
              if(turn.getBoundingClientRect().bottom>innerHeight)turn.scrollIntoView({block:'end',inline:'nearest'});
            }
          }
        });
        toggle.textContent='Back to shot';
        status.textContent=handoff;
        tip.textContent='Results stay in this rehearsal. Edit the timing, actions and endings in Film stage.';
        const teams=info.teams.slice().sort((a,b)=>Number(b.key==='takeover')-Number(a.key==='takeover'));
        offer({teams},'Ask about this choice',()=>[
          'Playable rehearsal. '+handoff,info.labels.join(' · '),record.summary()
        ].join('\n'),{at:settings.at,pause:viewer.pause,notes:choiceNotes});
        if(document.activeElement===document.body||document.activeElement===toggle){
          const next=stage.querySelector('[data-ip-play]');
          next.focus({preventScroll:true});
          stage.scrollIntoView({block:'nearest',inline:'nearest'});
        }
      }catch{
        if(current!==session||lost)return;
        restore();
        if(!lost)status.textContent='Could not open the choice. Try again or use Edit shot.';
      }finally{
        if(current===session)toggle.disabled=play.disabled=seek.disabled=false;
      }
    };
    toggle.hidden=false;
    canvas.addEventListener('webglcontextlost',failed,{signal:current.signal});
    seek.max=String(frames);
    seek.oninput=()=>{pause();try{draw(Number(seek.value)-1)}catch{failed()}};
    play.onclick=()=>{
      if(animation!==null)return pause();
      const start=frame===frames-1?0:frame;
      const at=performance.now();
      const advance=now=>{
        if(session!==current)return;
        const next=Math.min(frames-1,start+Math.floor(Math.max(0,now-at)*fps/1000));
        if(next!==frame)try{draw(next)}catch{return failed()}
        if(next===frames-1)return pause();
        animation=requestAnimationFrame(advance);
      };
      play.textContent='Pause';
      animation=requestAnimationFrame(advance);
    };
    controls.hidden=false;
    draw(0);
    cameraReview();
  }
  async function open(type,choice,token){
    release();
    const id=source();
    if(!id)return close(false);
    const current=session=new AbortController();
    projected={id,type,token:token??id,choice};
    const path=(kind,level)=>base+'/canvas/rehearse?brief='+encodeURIComponent(projected.token)+'&type='+kind+
      (level?'&genre='+encodeURIComponent(level):'');
    wait.hidden=true;
    desk.hidden=false;
    status.textContent=type==='game'?'Preparing a starter level…':'Setting up the camera…';
    if(type!=='game'||!choice)genre.hidden=true;
    if(document.activeElement!==genre){
      back.focus({preventScroll:true});
      desk.scrollIntoView({block:'start'});
    }
    try{
      const response=await fetch(path(type,choice),{signal:current.signal,redirect:'error',headers:{Accept:'application/json'}});
      if(current!==session)return;
      if(!response.ok)throw new Error('unavailable');
      const info=await response.json();
      if(current!==session)return;
      part(info.range);
      if(type==='game')showGame(info,path);
      else await showFilm(info,current);
    }catch{
      if(current!==session)return;
      controls.hidden=true;
      status.textContent=editor.hidden?'Could not open this rehearsal. Return to the latest brief and try again.':
        'Open Film stage on a WebGL 2 device to try the camera test.';
    }
  }
  prompt.addEventListener('click',event=>{
    const button=event.target.closest('[data-rehearse]');
    if(button)open(button.dataset.rehearse);
  });
  genre.onchange=()=>open('game',genre.value,projected?.token);
  el('[data-return-brief]').onclick=back.onclick=()=>close(true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  window.addEventListener('pagehide',()=>close(false));
  return revision=>{
    if(projected&&(revision||source()!==projected.id))close(!revision&&desk.contains(document.activeElement));
  };
}
