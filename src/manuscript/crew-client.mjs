import {crewGuidance} from './crew-guidance.mjs';

function outcomes(fields){
  const copy={...fields,line:fields.leftValue,reminder:fields.leftValue,clue:fields.rightValue};
  for(const path of ['left','right']){
    copy[path+'Reply']=fields[path];
    copy[path+'Later']=fields[path+'Value'];
  }
  return copy;
}

export function scenePanel(form,selectPassage,onChange,setFilling,screen,editReading){
  const panel=form.querySelector('[data-crew]');
  if(!panel)return;
  const el=tag=>form.querySelector('[data-crew-'+tag+']');
  const {endpoint,project,receipt,reopen}=panel.dataset;
  const permission=el('mode');
  const brief=el('brief'),mix=el('mix'),develop=el('develop');
  const script=el('script'),desk=brief||script;
  const versions=[...panel.querySelectorAll('[data-crew-versions] button')];
  let version='outcomes';
  const mine=()=>brief&&version==='mine';
  const editor=brief&&editReading(form,el,outcomes,sync);
  for(const choice of versions)choice.onclick=()=>{
    if(pending||!review?.proposal)return;
    version=choice.dataset.version;
    compare(review.proposal,review);
    sync();
  };
  if(brief)el('switch').onclick=()=>{
    const active=versions.find(b=>b.getAttribute('aria-pressed')==='true');
    active.focus({preventScroll:true});
    active.scrollIntoView({block:'center'});
  };
  if(brief)el('literal').onchange=()=>compare(review.proposal,review);
  if(brief)el('alternatives').onchange=()=>compare(review.proposal,review);
  const commandA=panel.querySelector('[data-command-a]'),commandB=panel.querySelector('[data-command-b]');
  const keepA=panel.querySelector('[data-keep-a]'),keepB=panel.querySelector('[data-keep-b]');
  const finalImage=panel.querySelector('[data-final-image]');
  const film=!!finalImage;
  const original=el('return');
  if(original)original.onchange=()=>compare(review.proposal,review);
  const keepAction=()=>original?.value==='original';
  const listen=el('listen');
  if(listen)listen.onchange=()=>compare(review.proposal,review);
  const edited=new Set();
  const ask=panel.querySelector('[data-ask-crew]'),direction=panel.querySelector('[data-direction]');
  const button=el('control'),note=el('message'),use=el('use'),restore=el('restore');
  const value=key=>form.elements.namedItem(key).value;
  const selected=pin=>pin.decision===value('decision')&&pin.start===Number(value('start'))&&pin.end===Number(value('end'));
  const actions={approve:'Approve the six assignments',pause:'Pause crew',resume:'Resume crew'};
  // A discussion on the desk owns its submitted copy. A chapter discussion
  // instead follows an occurrence in the deliberately selected approval.
  const match=()=>(desk?!!review?.brief:review?.pin&&selected(review.pin))&&(!film||value('format')===review.format);
  const fields=new Map();
  let review,active,timer,pending=false,undo,request=panel.dataset.request,sequence=0;
  const tell=text=>{if(note.textContent!==text)note.textContent=text};
  const element=(tag,words)=>{const node=document.createElement(tag);node.textContent=words;return node};
  const guidance=crewGuidance(panel,project,()=>sync());
  function sync(){
    if(script){
      el('compose').inert=pending;
      form.querySelector('button[type=submit]').disabled=pending;
    }
    if(ask)ask.disabled=pending||!guidance.ready()||!(desk?desk.value.trim():value('end'))||form.querySelector('button[type=submit]').disabled;
    if(listen)listen.disabled=pending;
    if(original)original.disabled=pending;
    const changed=!!review&&!match();
    restore.hidden=!changed||review.stale;
    button.disabled=pending||changed&&review.action!=='pause';
    use.disabled=pending||changed||!!(mine()&&editor.invalid());
    el('preview').disabled=use.disabled;
    if(mix){
      const ready=!!value('opening').trim()&&!!value('clue').trim();
      mix.hidden=!review?.proposal||version!=='scene'||!ready||review.stale;
      const cut=form.elements.openingCut;
      el('play').disabled=use.disabled||!cut.validity.valid;
      el('mix-note').textContent=!cut.validity.valid?'Check Reveal timing on the desk before playing.':
        'Your Opening and Clue at '+(cut.value?'frame '+cut.value:'automatic timing')+
        ' with the crew’s dialogue, choices and endings. This comparison stays on your device.';
    }
    if(brief){
      el('compose').inert=pending;
      el('rewrite').inert=pending;
      el('paths').inert=pending;
      el('literal').disabled=pending;
      el('alternatives').disabled=pending;
      el('skip').disabled=use.disabled;
      for(const choice of versions)choice.disabled=pending;
    }
    el('again').disabled=pending;
    el('retry').disabled=pending;
    el('undo').hidden=!undo;
    const mismatch=[...fields.values()].some(origin=>(!desk&&!selected(origin.pin))||(film&&origin.format!==value('format')));
    el('source').hidden=!mismatch;
    el('source').textContent=mismatch?(script?'Some suggestions were made for a different frame shape. Check the shots before saving.':film?'Some directions came from a different passage or frame shape. Check them before saving.':
      'Some of these lines came from a different passage. Return to that passage or check the lines before saving.'):'';
    panel.querySelectorAll('[data-crew-id]').forEach(b=>{b.disabled=pending;b.setAttribute('aria-pressed',String(active===b.dataset.crewId))});
  }
  if(permission){
    const terms=el('terms').textContent,submit=ask.textContent;
    permission.onchange=()=>{
      const auto=permission.value==='yolo';
      el('terms').textContent=auto?'This enables automatic planning for specialist conversations and the Main Studio Agent. This mission starts immediately.':terms;
      ask.textContent=auto?'Allow automatic planning and start':submit;
    };
  }
  // Directions and explicit outcomes belong to the selected occurrence.
  // Switching paragraphs must never silently send the previous one's notes.
  const drafts=new Map(),key=()=>desk?'desk':value('start')+'-'+value('end');
  const notes=film?[direction,finalImage]:[direction,keepA,keepB,...(brief?[commandA,commandB]:[])];
  // Scene files deliberately contain no private instructions. Warn only
  // for a separate, unsent draft, even when a previous reading is open.
  const words=()=>[desk,...notes].map(field=>field.value.trim()).concat(develop?.checked?'develop':'');
  let saved=desk&&words();
  const unsent=()=>words().some(Boolean)&&words().some((word,i)=>word!==saved[i]);
  if(desk){
    desk.addEventListener('input',sync);
    form.addEventListener('deskready',sync);
    form.addEventListener('draftreplacement',()=>{
      guidance.reset();
      fields.clear();
      undo=null;
      sync();
    });
  }
  if(!desk)for(const field of notes)field.addEventListener('input',()=>drafts.set(key(),notes.map(f=>f.value)));
  form.addEventListener('passagechange',()=>{
    guidance.reset();
    const saved=drafts.get(key());
    notes.forEach((f,i)=>{f.value=saved?.[i]??''});
    if(!film&&(keepA.value||keepB.value))keepA.closest('details').open=true;
    sync();
  });
  form.addEventListener('input',event=>{
    const name=event.target.name;
    if(!name)return;
    edited.add(name);
    fields.delete(name);
    if(undo?.some(([key])=>key===name))undo=null;
    sync();
  });
  form.addEventListener('submit',event=>{
    if(!el('source').hidden&&!window.confirm(script?'Keep film suggestions for a different frame shape?':
      film?'Keep suggestions from a different passage or frame shape on this board?':
      'Keep suggestions from a different passage in this take?')){
      event.preventDefault();
      event.stopImmediatePropagation();
      el('source').scrollIntoView({block:'center'});
    }
  });
  function suggestions(){
    if(mine())return editor.revised();
    const suggested={...review.proposal.fields};
    if(keepAction())suggested.picture2=original.dataset.original;
    if(film&&listen.value==='alternate')Object.assign(suggested,review.proposal.sound?.other);
    if(brief&&version==='outcomes')return outcomes(suggested);
    if(brief&&el('alternatives').checked)Object.assign(suggested,review.proposal.alternatives);
    if(brief)editor.applyReactions(review,suggested);
    if(!film&&(brief||review.kept)&&el('literal').checked){
      suggested.leftLater=suggested.leftValue;
      suggested.rightLater=suggested.rightValue;
    }
    return suggested;
  }
  function canFill(key){
    if(brief&&key==='film')return false;
    const field=form.elements.namedItem(key);
    if(!field)return false;
    if(!field.value.trim())return true;
    return film&&el('literal').checked&&/^(?:name|frames)[123]$/u.test(key)&&
      !field.hasAttribute('data-from-opening')&&!edited.has(key)&&!fields.has(key)&&field.value===field.defaultValue;
  }
  function apply(lines=suggestions()){
    const changes=[];
    for(const [key,text] of Object.entries(lines)){
      const field=form.elements.namedItem(key);
      if(!canFill(key)||field.value===text||mine()&&!text)continue;
      changes.push([key,field.value]);
      field.value=text;
      fields.set(key,{pin:review.pin,format:review.format});
    }
    if(!changes.length){
      tell('Every field already has an entry. Clear one to try a crew suggestion.');
    }else{
      undo=changes;
      onChange();
      tell((film?'Updated '+undo.length+(undo.length===1?' field.':' fields.'):
        undo.length===1?'Filled one empty field.':'Filled '+undo.length+' empty fields.')+
        ' Review the wording before saving. Your existing words are unchanged.');
    }
    if(film)form.dispatchEvent(new Event('timingchange'));
    sync();
  }
  async function verified(next){
    if(pending||!match()||form.closest('[aria-busy="true"]'))return;
    const last=review;
    setFilling(true);
    tell(desk?'Checking the brief and crew…':'Checking the passage and crew…');
    try{
      const refreshed=await load(active);
      if(!refreshed?.proposal||last.id!==active||!match()||form.closest('[aria-busy="true"]'))return;
      if(last.reviewed!==refreshed.reviewed||JSON.stringify(last.proposal)!==JSON.stringify(refreshed.proposal)){
        tell('The reading changed. Check the proposal again before filling.');
        return;
      }
      next();
    }finally{
      setFilling(false);
      sync();
    }
  }
  use.onclick=()=>verified(apply);
  async function useLine(key,text){
    let focus=note;
    await verified(()=>{
      const field=form.elements.namedItem(key);
      if(!field||suggestions()[key]!==text)return;
      if(!field.value.trim())apply({[key]:text});
      else tell('Your entry is still in place.');
      focus=field;
    });
    focus.focus();
  }
  const audition=(button,afterSkip=false,withOpening=false)=>verified(()=>screen(button,{
    afterSkip,withOpening,
    ...(film&&review.proposal.sound&&{sound:{
      listen:el('difference').textContent,
      alternate:()=>listen.value==='alternate',
      switchCues(){
        listen.value=listen.value==='original'?'alternate':'original';
        compare(review.proposal,review);
        return suggestions();
      }
    }}),
    keptAction:keepAction(),proposed:film?suggestions():review.proposal.fields,fill:suggestions(),kept:review.kept,local:!!mine(),literal:brief?version!=='scene':el('literal').checked,
    replies:review.replies.map(r=>r.name),useLine,canFill,reason:review.proposal.reason,check:review.proposal.check
  }));
  el('preview').onclick=()=>audition(el('preview'));
  if(mix)el('play').onclick=()=>audition(el('play'),false,true);
  if(brief)el('skip').onclick=()=>audition(el('skip'),true);
  el('undo').onclick=()=>{
    for(const [key,text] of undo??[]){
      const field=form.elements.namedItem(key);
      if(key==='film')for(const radio of field)radio.checked=radio.value===text;
      else field.value=text;
      fields.delete(key);
    }
    undo=null;
    if(film)form.dispatchEvent(new Event('timingchange'));
    if(brief)onChange();
    tell('Removed the last fill.');
    sync();
    use.focus();
  };
  restore.onclick=()=>{
    if(film)form.elements.namedItem('format').value=review.format;
    if(!desk)selectPassage(review.pin.start,review.pin.end,true);
    else if(script)form.dispatchEvent(new Event('timingchange'));
    sync();
    (review.proposal?use:button).focus();
  };
  function showTurns(rows){
    const list=el('turns');
    for(const [i,row] of rows.entries()){
      const existing=list.children[i],state=row.body?'Replied':i===rows.findIndex(r=>!r.body)?'Next':'Waiting';
      if(existing?.dataset.phase===state&&existing.dataset.route===row.route)continue;
      const part=document.createElement('details'),heading=element('summary',row.name);
      part.dataset.phase=state;
      part.dataset.route=row.route;
      heading.append(element('small',state+(!row.usesDefault&&!row.body?' · '+row.route:'')));
      part.append(heading,element('small',row.route),element('p',row.job));
      if(row.body){const words=element('p',row.body);words.className='prose';part.append(words)}
      if(!existing){list.append(part);continue}
      part.open=existing.open;
      const focused=existing.contains(document.activeElement);
      existing.replaceWith(part);
      if(focused)heading.focus({preventScroll:true});
    }
  }
  function compare({fields:f,reason,check,warnings,alternatives},data){
    const literal=brief&&version==='outcomes';
    if(brief){
      editor.display(data,mine());
      el('ruling').hidden=mine();
      el('writing').hidden=version!=='scene';
      el('ending').hidden=version!=='scene';
      el('buttons').hidden=version!=='scene'||!alternatives||
        (alternatives.left===f.left&&alternatives.right===f.right);
      for(const choice of versions)choice.setAttribute('aria-pressed',String(choice.dataset.version===version));
      el('preview').textContent=mine()?'Watch my version':'Try the crew’s scene';
      if(mine()){
        use.textContent='Fill empty fields from my version';
        el('mode-note').textContent='Try your own words. Nothing goes to the crew. Save a copy or fill the desk before leaving.';
        return;
      }
      el('opening').textContent=f.opening;
      el('heading').textContent=literal?'Outcome check':'Full scene';
      use.textContent=literal?'Fill from outcomes':'Fill from full scene';
      el('mode-note').textContent=literal?'See '+(data.kept?'your two outcomes':'the Screenwriter’s proposed outcomes')+
        ' in A, B order before choosing. Each action leads to its exact outcome.':
        el('literal').checked?'Keep the dialogue and actions. Finish on the two exact outcomes.':
        'Try the crew’s clue, dialogue and later scenes. Does each ending honor its outcome?';
      if(!literal)el('mode-note').textContent+=' Edit either reaction under its action. Your changes stay here until you fill the desk.';
    }
    else if(!script){
      const {start,end}=data.pin;
      el('quote').textContent=document.querySelector('[data-body]').value.slice(start,end);
    }
    el('check').textContent=check;
    el('warnings').textContent=warnings.join(' ');
    if(film){
      el('sound').hidden=!data.proposal.sound;
      const solo=data.proposal.sound;
      el('difference').textContent=solo?'One sound on shot '+solo.soloShot+' · '+solo.listen:'';
      const cues=suggestions();
      el('clue').textContent=f.title;
      el('reminder').textContent=f.intent;
      el('paths').replaceChildren(...[1,2,3].map(n=>{
        const part=document.createElement('div');
        part.append(element('strong','0'+n+' · '+f['name'+n]),element('small',f['frames'+n]+' frames · 24 fps'));
        if(n===3&&data.kept)part.append(element('small','Your last picture'));
        if(n===2&&original){
          part.append(element('small',keepAction()?'Selected · From your take':'Selected · Storyboard Artist'),
            element('p',cues.picture2),element('small',keepAction()?'Storyboard Artist':'From your take'),
            element('p',keepAction()?f.picture2:original.dataset.original));
        }else part.append(element('p',f['picture'+n]));
        part.append(element('p',cues['notes'+n]));
        return part;
      }));
      el('why').textContent=reason;
      return;
    }
    el('clue').textContent=f.clue;
    el('line').textContent=f.line;
    el('reminder').textContent=f.reminder;
    const buttons=alternatives&&!literal&&el('alternatives').checked?alternatives:f;
    el('paths').replaceChildren(...['left','right'].map((key,i)=>{
      const part=document.createElement('div');
      part.append(element('strong','AB'[i]+' · '+buttons[key]));
      if(alternatives&&!literal&&alternatives[key]!==f[key]){
        part.append(element('small',buttons===f?'Designer’s button':'Your button'),
          element('p',buttons===f?alternatives[key]:f[key]));
      }
      const cues=[[data.kept?'Your outcome':'Proposed outcome','Value']];
      if(!literal)cues.push(['Now','Reply'],[brief&&el('literal').checked?'Writer’s alternative':'Later','Later']);
      for(const [name,suffix] of cues){
        if(brief&&suffix==='Reply')editor.reaction(part,data,key,'AB'[i],buttons[key]);
        else part.append(element('small',name),element('p',f[key+suffix]));
      }
      return part;
    }));
    el('why').textContent=buttons[f.film]+' · '+reason;
  }
  function show(data,select){
    if(review?.id!==data.id){
      el('turns').replaceChildren();
      if(brief){
        version='outcomes';
        el('alternatives').checked=false;
      }
      if(listen)listen.value='original';
      if(original)original.value='crew';
      el('literal').checked=film||!!data.kept||data.approach==='develop';
    }
    review=data;
    active=data.id;
    const {action,replies,proposal,stale,dispatch}=data;
    guidance.report(data);
    if(select&&!stale&&!brief){
      if(film&&!edited.has('format')){
        form.elements.namedItem('format').value=data.format;
        if(script)form.dispatchEvent(new Event('timingchange'));
      }
      if(!script)selectPassage(data.pin.start,data.pin.end,true);
    }
    el('compose').hidden=true;
    el('board').hidden=false;
    el('open').href=project+'/missions/'+active;
    el('again').hidden=false;
    el('retry').hidden=true;
    el('ruling').hidden=!proposal;
    if(desk){
      el('quote').textContent=data.brief;
      el('again').textContent=unsent()?'Return to my unsent brief':'Ask for another reading';
    }
    if(brief){
      editor.recover(data);
      el('approach').hidden=stale||data.approach!=='develop';
      el('check-mode').hidden=!proposal;
      el('skip').hidden=!proposal;
      const hint=form.closest('[data-desk]').querySelector('[data-reading] [role=status]');
      if(hint)hint.textContent='';
    }else el('ending').hidden=!film&&!data.kept;
    use.hidden=!proposal;
    el('preview').hidden=!proposal;
    button.hidden=!action;
    if(action)button.textContent=actions[action];
    el('count').textContent=stale?'Earlier discussion':replies.filter(r=>r.body).length+' of '+replies.length+' replies';
    el('destinations').textContent=stale?'':'Models · '+[...new Set(replies.map(r=>r.route))].join(' / ');
    el('kept').textContent=stale?'':film?('Film · '+data.format+(data.kept?'\nYour last picture · '+data.kept.picture3:'')):
      proposal?'':['left','right'].flatMap((key,i)=>[
        ...(data.commands?['Your action '+'AB'[i]+' · '+data.commands[key]]:[]),
        ...(data.kept?['Your outcome '+'AB'[i]+' · '+data.kept[key+'Value']]:[])
      ]).join('\n');
    if(stale){
      el('turns').replaceChildren();
      el('paths').replaceChildren();
      el('quote').textContent='';
      tell(data.referenceChanged?'A reference changed. Review the new version in Continuity. The original conversation is in Missions.':desk?'The permissions or evidence changed. The original discussion is in Missions.':
        'The passage, permissions or evidence changed. The original mission is preserved. Reopen the chapter to ask again.');
      return;
    }
    showTurns(replies);
    const next=replies.find(r=>!r.body);
    const failed=['failed','uncertain','needs-evidence','interrupted','cancelled'].includes(next?.state);
    const lead=data.direction?'Your direction · '+data.direction+'\n\n':'';
    const status=proposal?'A proposal is ready. Check the crew’s words before using them.':
      failed?'Open the mission to review the stopped assignment.':
      action==='approve'?'Review the '+(desk?'brief':'passage')+' and six assignments. Approval sends this text and the earlier replies to the listed models.':
      action==='resume'?'Crew paused. The current assignment may still finish.':
      !dispatch?'Dispatch is held on the Studio host.':next?'Next · '+next.name:'Open the full mission to see what happened.';
    tell(lead+status);
    if(proposal){
      compare(proposal,data);
    }else if(action==='pause'&&!failed&&dispatch){
      timer=setTimeout(check,2100);
    }
    el('retry').hidden=!!proposal;
  }
  function remember(data){
    if(panel.querySelector('[data-crew-id="'+data.id+'"]'))return;
    const history=el('history'),b=element('button',desk?'Brief · '+[...data.brief].slice(0,48).join(''):'Reading at character '+(data.pin.start+1));
    b.type='button';b.className='quiet';b.dataset.crewId=data.id;
    history.prepend(b);
    if(history.children.length>8)history.lastElementChild.remove();
  }
  async function load(id,fields,select=false,background=false){
    if(pending)return;
    const attempt=++sequence;
    clearTimeout(timer);
    pending=!background;
    sync();
    if(fields)tell(id?'Updating the mission…':'Preparing the six assignments…');
    try{
      const response=await fetch(endpoint+(id?'?mission='+encodeURIComponent(id):''),{
        redirect:'error',headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(15000),
        ...(fields&&{method:'POST',body:new URLSearchParams(fields)})
      });
      const data=await response.json();
      if(attempt!==sequence)return;
      if(!response.ok){tell(data.error||'Reopen the source to check the crew.');return}
      if(!id){
        guidance.reset();
        if(desk)saved=words();
        request=data.next;
        panel.dataset.scope=data.scopeId;
        const mode=panel.dataset.mode=fields.mode;
        if(permission)el('first').hidden=true;
        if(ask){
          ask.textContent=mode==='mission'?'Draft crew mission':'Ask the crew now';
          el('terms').textContent=mode==='mission'?'Approve the mission before the crew begins.':'Automatic planning is on. Asking starts this mission.';
        }
      }
      remember(data);
      show(data,select);
      if(desk&&panel.open&&(!id||select)){
        note.focus({preventScroll:true});
        note.scrollIntoView({block:'start'});
      }
      return data;
    }catch{
      if(attempt!==sequence)return;
      tell('Could not confirm the crew update. Your draft is still here. Check the connection before trying again.');
      if(id&&active===id)el('retry').hidden=false;
    }finally{
      if(attempt===sequence){pending=false;sync()}
    }
  }
  button.onclick=()=>load(active,{intent:review.action,reviewed:review.reviewed});
  el('retry').onclick=()=>load(active);
  if(ask)ask.onclick=()=>{
    if(!guidance.ready())return;
    const {scope,mode}=panel.dataset;
    const left=commandA?.value.trim(),right=commandB?.value.trim();
    if(!!left!==!!right){
      tell('Give the crew both actions or leave both blank.');
      commandA.closest('details').open=true;
      (left?commandB:commandA).focus();
      return;
    }
    const leftValue=keepA?.value.trim(),rightValue=keepB?.value.trim();
    if(!!leftValue!==!!rightValue){
      tell('Give the crew both outcomes or leave both blank.');
      keepA.closest('details').open=true;
      (leftValue?keepB:keepA).focus();
      return;
    }
    load(null,{...guidance.fields(),requestId:request,scopeId:scope,mode:!scope&&permission?permission.value:mode,receipt,
      ...(develop?.checked&&{approach:'develop'}),
      ...(desk&&form.elements.namedItem('path')&&{path:value('path')}),
      ...(script?{brief:script.value}:brief?{brief:brief.value,left,right,...(form.elements.namedItem('after')?.value&&{after:value('after')})}:
        {decision:value('decision'),start:value('start'),end:value('end')}),direction:direction.value,
      ...(film?{format:value('format'),finalImage:finalImage.value}:{leftValue,rightValue})});
  };
  el('again').onclick=()=>{
    clearTimeout(timer);
    sequence++;
    if(desk&&!unsent()&&!(desk.readOnly&&review.stale)){
      desk.value=review.stale?'':review.brief;
      direction.value=review.stale?'':review.direction;
      if(script)finalImage.value=review.stale?'':review.kept?.picture3??'';
      else{
        if(develop)develop.checked=!review.stale&&review.approach==='develop';
        commandA.value=review.stale?'':review.commands?.left??'';
        commandB.value=review.stale?'':review.commands?.right??'';
        keepA.value=review.stale?'':review.kept?.leftValue??'';
        keepB.value=review.stale?'':review.kept?.rightValue??'';
      }
      saved=words();
    }
    if(!desk&&match()&&!review.stale&&!drafts.has(key())){
      direction.value=review.direction;
      if(film)finalImage.value=review.kept?.picture3??'';
      else{
        keepA.value=review.kept?.leftValue??'';
        keepB.value=review.kept?.rightValue??'';
      }
      drafts.set(key(),notes.map(f=>f.value));
    }
    if(!film&&(keepA.value||keepB.value||commandA?.value||commandB?.value))keepA.closest('details').open=true;
    review=active=null;
    editor?.recover();
    el('compose').hidden=false;
    el('board').hidden=true;
    tell('');
    sync();
    (desk||direction).focus();
  };
  el('history').onclick=event=>{
    const id=event.target.dataset.crewId;
    if(id)load(id,null,true);
  };
  function check(){
    clearTimeout(timer);
    if(active&&panel.open&&!document.hidden&&!review?.proposal)load(active,null,false,true);
  }
  panel.addEventListener('toggle',check);
  document.addEventListener('visibilitychange',check);
  sync();
  if(reopen)load(reopen,null,true);
  if(desk)return {leaving(){
    return [unsent()?'Your unsent crew brief will be lost.':'',
      editor?.unfilledReactions()?'Your reaction edits in Full scene will be lost.':'',
      editor?.unfilled()?'Changes in My version will be lost unless you downloaded them.':''].filter(Boolean).join(' ');
  },copy(text,aim='',last,fixed){
    if(pending||desk.readOnly||el('compose').hidden)return false;
    const ending=last!==undefined&&film;
    if(fixed||text!==desk.value.trim()||ending&&last!==finalImage.value.trim()){
      const prompt=fixed?'Replace the current crew brief, direction, actions and outcomes with the selected copy?':
        ending?'Replace the brief, direction and last picture with this ending?':
        script?'Replace the film brief and clear the direction and last picture?':'Replace the brief and clear its actions, direction and outcomes?';
      if(words().some(Boolean)&&!confirm(prompt))return false;
      guidance.reset();
      desk.value=text;
      if(develop)develop.checked=!!aim;
      desk.rows=text.includes('\n')?8:4;
      for(const field of notes)field.value='';
      if(ending)finalImage.value=last;
      if(fixed){
        commandA.value=fixed.left??'';
        commandB.value=fixed.right??'';
        keepA.value=fixed.leftValue??'';
        keepB.value=fixed.rightValue??'';
        keepA.closest('details').open=true;
      }
      sync();
    }
    if(aim&&!direction.value.trim())direction.value=aim;
    panel.open=true;
    desk.setSelectionRange(0,0);
    desk.focus();
    desk.scrollTop=0;
    return true;
  }};
}
