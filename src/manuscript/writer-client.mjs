import {revealSummary} from './knowledge.mjs';
import {editorialLines,echo} from './writer-lines.mjs';

function element(type,text,css){
  const el=document.createElement(type);
  el.textContent=text;
  if(css)el.className=css;
  return el;
}

function reviseCut(rows,add,replace){
  const edited=rows.at(-1).words;
  const [first,middle,last]=edited.passage.split('\n\n');
  const choices=editorialLines(rows.filter(row=>row.part==='write').map(row=>({by:row.name,passage:row.words.passage})));
  const box=element('details','','mw-cut');
  box.append(element('summary','Try a different combination'),element('p','Make a local variation. The team’s proposals stay as written. Add it to your draft before leaving.'));
  function pick(name,from,expected){
    const label=element('label',name);
    const select=element('select','');
    for(const [i,row] of choices.entries()){
      const selected=row.by===from&&row.text===expected;
      select.add(new Option(row.by+' · '+row.text,i,selected,selected));
    }
    label.append(select);box.append(label);
    return select;
  }
  const opening=pick('Opening',edited.openingFrom,first);
  const label=element('label','Transition');
  const bridge=element('textarea','');
  bridge.value=middle;bridge.rows=3;bridge.maxLength=1000;
  label.append(bridge);box.append(label);
  const ending=pick('Ending',edited.endingFrom,last);
  const preview=element('p','','mw-prose'),notice=element('p','','mw-check');
  preview.dir='auto';notice.setAttribute('role','status');
  function update(){
    const lines=[choices[opening.value].text,bridge.value.trim(),choices[ending.value].text].filter(Boolean);
    preview.textContent=lines.join('\n\n');
    notice.textContent=echo(lines);
  }
  const use=element('button','Add my variation','quiet');
  use.type='button';
  use.onclick=()=>add(preview.textContent,'your variation');
  box.append(preview,notice,use);
  if(replace){
    const tryIt=element('button','Try my variation in place','quiet');
    tryIt.type='button';
    tryIt.onclick=()=>replace(preview.textContent,'your variation');
    box.append(tryIt);
  }
  box.oninput=update;
  update();
  return box;
}

export function writingDesk(desk,sources,append,replace,sequence){
  const room=desk.querySelector('[data-writing]');
  if(!room)return;
  const {first,second,endpoint}=room.dataset;
  const ui=key=>room.querySelector('[data-wr-'+key+']');
  const panel=ui('session'),history=ui('history'),note=ui('note'),go=ui('go');
  const range=sequence?.selectRange(room,ui);
  const pins={A:null,B:null};
  let busy=false,review,ticket,timer,active='';
  const currentLink=id=>{
    if(location.hash.startsWith('#writing-room')||id)
      window.history.replaceState(null,'',location.pathname+location.search+'#writing-room'+(id?'='+id:''));
  };
  function setup(){
    clearTimeout(timer);
    active='';review=ticket=null;history.value='';
    panel.hidden=true;ui('setup').hidden=false;note.textContent='';ui('added').textContent='';
    currentLink('');
  }
  function choose(source,clear=false){
    if(busy)return;
    setup();
    room.open=true;
    const {text,side,offset=0}=source;
    const value=ui('text="'+side+'"');
    let start=text.selectionStart,end=text.selectionEnd;
    if(start===end){start=0;end=text.value.length;}
    const selection=text.value.slice(start,end);
    if(!clear&&(!selection.trim()||selection.length>1500||!selection.isWellFormed())){
      note.textContent='Highlight up to 1,500 characters in draft '+side+' and choose For team.';
      text.focus();
      return;
    }
    pins[side]=clear?null:{start:offset+start,end:offset+end};
    value.textContent=clear?'No excerpt chosen':selection;
    ui('clear="'+side+'"').hidden=clear;
    ui('use="'+side+'"').textContent=replace?(clear?'Choose passage':'Update selection'):clear?'Choose '+side:'Replace '+side;
    if(replace){
      const caption=ui('line');
      caption.textContent=clear?'Original passage':'Original · Line '+source.full.slice(0,start).split('\n').length;
    }
    source.pick.textContent=clear?'For team':'Chosen · Update';
    if(!clear)value.scrollIntoView({block:'nearest'});
  }
  for(const source of sources){
    source.pick=source.text.closest('[data-source]').querySelector('[data-team-excerpt]');
    source.pick.onclick=()=>choose(source);
    ui('use="'+source.side+'"').onclick=()=>choose(source);
    ui('clear="'+source.side+'"').onclick=()=>choose(source,true);
  }
  const references=[...room.querySelectorAll('[data-wr-ref]')];
  const quote=box=>ui('quote="'+box.value+'"');
  function updateReferences(){
    const picks=references.filter(box=>box.checked);
    for(const box of references){
      box.disabled=picks.length>=4&&!box.checked;
      const linked=quote(box);
      if(linked){
        linked.disabled=!box.checked;
        if(!box.checked)linked.checked=false;
      }
    }
  }
  for(const box of references)box.onchange=updateReferences;
  updateReferences();
  const boxes=[...room.querySelectorAll('[data-wr-writer]')],opening=ui('opening');
  function updateRoster(){
    const old=opening?.value;
    const selected=boxes.filter(box=>box.checked);
    opening?.replaceChildren(...selected.map(box=>new Option(box.dataset.name,box.value,false,old===box.value)));
    if(opening)opening.disabled=!selected.length;
    if(sequence)ui('preview').disabled=busy||selected.length<2||range().count<2;
    for(const box of boxes)box.disabled=selected.length===4&&!box.checked;
  }
  if(sequence)room.addEventListener('sequencechange',updateRoster);
  for(const box of boxes)box.addEventListener('change',updateRoster);
  updateRoster();
  desk.querySelector('a[href="#writing-room"]')?.addEventListener('click',()=>{room.open=true;});
  ui('jump').onclick=()=>{
    const card=ui('replies').querySelector(sequence?'[data-part=chair]':'[data-part=edit]');
    card.focus({preventScroll:true});card.scrollIntoView({block:'start'});
  };
  function read(){
    const rule=ui('rule').selectedOptions[0];
    const writers=boxes.filter(box=>box.checked).map(box=>box.value).sort((a,b)=>Number(b===opening?.value)-Number(a===opening?.value));
    const selected=references.filter(box=>box.checked).map(box=>({pick:box.value,quote:!!quote(box)?.checked}));
    if(sequence)return JSON.stringify({version:4,first,second,...range(),references:selected,writers,
      rule:rule.value?{id:rule.value,version:Number(rule.dataset.version)}:null,
      direction:ui('aim').value.replace(/\r\n?/gu,'\n').trim()});
    if(room.hasAttribute('data-beat')){
      const context=[...room.querySelectorAll('[data-beat-part]:checked')].map(item=>item.value);
      return JSON.stringify({version:3,first,second,context,references:selected,writers,
        rule:rule.value?{id:rule.value,version:Number(rule.dataset.version)}:null,
        direction:ui('aim').value.replace(/\r\n?/gu,'\n').trim()});
    }
    return JSON.stringify({version:selected.length?2:1,...(selected.length&&{references:selected}),first,second,...pins,rule:rule.value?{id:rule.value,version:Number(rule.dataset.version)}:null,
      direction:ui('aim').value.replace(/\r\n?/gu,'\n').trim(),writers});
  }
  function showSources({source,labels}){
    const area=ui('sources');
    area.replaceChildren();
    function piece(name,body){
      area.append(element('strong',name),element('p',body,'mw-excerpt'));
    }
    if(source.outline){
      area.append(element('h3',source.outline.medium+' · Outline v'+labels.version));
      if(source.outline.choices)area.append(element('p','Only the numbered beats below go to the readers. A move must preserve existing setup order across the full outline.'));
      for(const [i,b] of source.outline.beats.entries())
        piece('Beat '+(b.number??labels.start+i+1)+' · '+b.key+(source.outline.move===b.key?' · Only this beat can move':'')+(b.after?' after '+b.after:''),[b.title,b.detail].filter(Boolean).join('\n'));
    }
    if(source.outline?.knowledge)piece('Who knows what?',revealSummary(source.outline.knowledge));
    if(source.beat){
      piece(labels.beat+' · '+source.beat.medium,source.beat.focus);
      for(const item of source.beat.context??[])piece(item.relation,item.text);
    }
    for(const side of ['A','B'])if(source[side])piece((replace?'Original':side)+' · '+labels[side].title+' · v'+labels[side].version+' · Line '+labels[side].line,source[side]);
    if(source.rule)piece('Rule · '+source.rule.title,source.rule.direction);
    for(const x of source.references??[]){
      piece(x.topic+' · '+x.name,x.guide);
      if(x.passage)piece('Selected words · '+x.name,x.passage);
    }
    if(source.direction)piece('Your direction',source.direction);
    area.append(element('p','The team receives only the words shown here as project context. Chapter titles, private notes and your draft below stay out of the model request.'));
  }
  const names={reader:'Independent reading',chair:'Recommendation',plan:'Plan',write:'Independent draft',critic:'Critique',edit:'Proposed edit'};
  const labels={guard:'Knowledge limit',openingFrom:'Opening from',endingFrom:'Ending from',reason:'Why',question:'For the author'};
  function showSeats(rows,fresh){
    const wrap=ui('replies');
    if(fresh)wrap.replaceChildren();
    for(const [i,row] of rows.entries()){
      const key=JSON.stringify(row);
      const prior=wrap.children[i];
      if(prior?.review===key)continue;
      const card=element('section','');
      card.review=key;
      card.dataset.part=row.part;
      card.tabIndex=-1;
      card.append(element('small',names[row.part]+(!sequence&&i===1?' · Opening':'')+' · '+(row.kept?'Kept':row.words?'Replied':row.state==='failed'?'Stopped':row.state||'Invited'),'ms-kicker'),
        element('h3',row.name),element('small',row.route,'mw-model'));
      if(row.words){
        for(const warning of row.checks??[])card.append(element('p',warning,'mw-check'));
        if(sequence)sequence.orderCard(card,row.words,review,sequence.apply,i);
        for(const [field,text] of Object.entries(row.words)){
          if(sequence&&(field==='order'||field==='focus'))continue;
          const writer=field.startsWith('quote')&&rows[Number(field.slice(5))]?.name;
          if(writer)card.append(element('strong','Excerpt · '+writer));
          else if(field!=='passage')card.append(element('strong',labels[field]||field[0].toUpperCase()+field.slice(1)));
          const para=element('p',text,field==='passage'?'mw-prose':'');
          para.dir='auto';
          card.append(para);
        }
        if(row.introduced?.length){
          const added=element('details','');
          added.append(element('summary','New wording in the plan'),
            element('p','These words were absent from the invitation. Check any new details before keeping them.'),
            element('p',row.introduced.join(' · '),'mw-excerpt'));
          card.append(added);
        }
        if(row.words.passage){
          const add=element('button','Add passage to my draft','quiet');
          add.type='button';
          function addText(text,by){
            if(desk.hasAttribute('aria-busy'))return;
            const success=append(text,by);
            ui('added').textContent=success?'Added the passage from '+by+'. You can edit it, undo it or keep both.':
              'This passage is too long for the space left in your draft.';
            if(success)desk.querySelector('#your-draft').scrollIntoView({block:'start'});
          }
          add.onclick=()=>addText(row.words.passage,row.name);
          card.append(add);
          function inPlace(text,by){
            if(desk.hasAttribute('aria-busy')||busy)return;
            const error=replace(text,by,review.range,review.source.A);
            ui('added').textContent=error;
            if(error)ui('added').scrollIntoView({block:'nearest'});
          }
          if(replace){
            const apply=element('button','Try in the selected passage','quiet');
            apply.type='button';
            apply.dataset.wrReplace='';
            apply.onclick=()=>inPlace(row.words.passage,row.name);
            card.append(apply);
          }
          if(row.part==='edit')card.append(reviseCut(rows,addText,replace?inPlace:null));
        }
      }else card.append(element('p',row.job));
      if(prior)prior.replaceWith(card);
      else wrap.append(card);
    }
  }
  function recovery({id,from,next,retry,replies,reviewed}){
    const area=ui('recovery');
    area.hidden=!from&&!next&&!retry;
    const stamp=JSON.stringify([id,from,next,retry]);
    if(area.stamp===stamp)return;
    area.stamp=stamp;
    area.replaceChildren();
    function button(label,run,css='quiet'){
      const btn=element('button',label,css);
      btn.type='button';
      btn.onclick=run;
      area.append(btn);
      return btn;
    }
    if(from){
      const n=replies.filter(row=>row.kept).length;
      if(n)area.append(element('p',n+(n===1?' reply kept':' replies kept')+' from earlier work. Only the remaining roles are invited.'));
      button('Earlier discussion',()=>request(from));
    }
    if(next)button('Open continuation',()=>request(next),'action');
    if(!retry)return;
    const {mode,blocked,receipt,requestId,seats}=retry;
    const saved=replies.filter(row=>row.words).length;
    area.append(element('strong',seats.length===1?'Finish the edit':'Invite the remaining '+seats.length+' specialists'));
    if(saved)area.append(element('p','Keep '+saved+(saved===1?' completed reply.':' completed replies.')+' The team will pick up where it stopped.'));
    for(const seat of seats){
      const line=element('div',seat.name+' · ');
      line.append(element('span',seat.route,'mw-route'));
      area.append(line);
    }
    area.append(element('p',blocked||(mode==='yolo'?'Automatic mode. Continuing starts the listed roles now.':
      'Review the new mission before sending. Your current draft stays here.')));
    if(!blocked)button(mode==='yolo'?'Continue now':'Prepare continuation',
      ()=>request(id,{intent:'continue',reviewed,receipt,requestId}),'action').dataset.wrContinue='';
  }
  function show(result){
    const {id,source,seats,replies,action,blocked,complete,stale,dispatch,mode}=result;
    const fresh=!id||id!==active;
    review=result;
    active=id||'';
    ui('setup').hidden=true;panel.hidden=false;
    if(fresh){
      ui('added').textContent='';
      showSources({source,labels:result.labels});
      ui('package').open=!id||action==='approve';
      currentLink(active);
      if(id&&!Array.from(history.options).some(opt=>opt.value===id))
        history.add(new Option('Discussion · '+(source.direction||(sequence?'Selected beats':'Selected excerpts')),id),1);
      history.value=active;
    }
    ui('title').textContent=!id?'Check your invitation':complete?'Compare the proposals':result.failed||result.held?'Discussion stopped':'Writing discussion';
    ui('link').hidden=!id;
    if(id)ui('link').href=endpoint.split('/manuscript/')[0]+'/missions/'+id;
    ui('adjust').textContent=id?'New invitation':'Edit invitation';
    ui('refresh').hidden=!id||complete;
    ui('jump').hidden=!replies?.at(-1)?.words;
    ui('progress').textContent=id?replies.filter(row=>row.words).length+' of '+replies.length+' replies · '+(complete?'Complete':result.failed||result.held?'Stopped':result.state):'';
    showSeats(replies||seats,fresh);
    recovery(result);
    ui('explain').textContent=!id?(blocked||(mode==='yolo'?
      'Automatic mode. Sending starts this team under the existing project permissions.':
      'Prepare a mission to review. No model runs until approval.')):
      stale?'A reference, rule or permission has changed. Read the earlier proposals here. Use a new invitation to continue.':
      result.held?'This discussion needs your attention in Full mission. Earlier replies are still available.':
      result.failed?replies.find(row=>row.state==='failed').name+' stopped. Earlier replies remain available. See Full mission for details.':
      complete&&sequence?'Compare each recommendation. Try one in your outline, then undo, edit or save an alternative. You choose what to keep.':
      complete?'Choose passages to add below or write your own. Every reply stays available. You decide what to keep.':
      action==='approve'?'Review the selection and model for each role. Approving will send the selected words to those models.':
      action==='resume'?'This discussion is paused.':!dispatch?'Dispatch is off on this host. Open the full mission to check its status.':
      action?'The team is working. You can write below while the replies arrive.':'Open the full mission to check the run.';
    go.hidden=id?!action:!!blocked;
    go.textContent=!id?(mode==='yolo'?'Send to the team':'Prepare mission'):
      ({approve:'Approve and ask the team',pause:'Pause',resume:'Resume'})[action]||'';
    if(fresh)ui('title').focus();
  }
  const arm=()=>{
    clearTimeout(timer);
    if(active&&room.open&&!document.hidden&&review?.dispatch&&review.action==='pause'&&!review.stale)
      timer=setTimeout(()=>void request(active),3500);
  };
  async function request(id,body){
    if(busy||desk.hasAttribute('aria-busy'))return;
    busy=true;clearTimeout(timer);
    const loading=!body&&id===active;
    if(!loading)note.textContent='Opening the writing room…';
    const controls=[history,go,ui('adjust'),ui('preview'),ui('refresh'),...ui('recovery').querySelectorAll('button')];
    for(const control of controls)control.disabled=true;
    let ok=false;
    try{
      const res=await fetch(endpoint+(id?'&mission='+encodeURIComponent(id):''),{
        method:body?'POST':'GET',redirect:'error',headers:{accept:'application/json'},
        ...(body&&{body:new URLSearchParams(body)})
      });
      const result=await res.json();
      if(!res.ok)throw Error(result.error||'Reopen the original discussion.');
      if(!id&&body?.selection!==read()){
        // The setup is editable during the preview round trip. Never replace
        // a newer selection with an invitation prepared for the old text.
        if(!result.id)throw Error('Your selection changed. Preview it again.');
      }
      if(!result.id)ticket={selection:body.selection,requestId:result.requestId,receipt:result.receipt};
      note.textContent='';show(result);ok=true;
    }catch(error){
      history.value=active;
      note.textContent=error.message||'Check the connection to Studio and try again.';
    }finally{
      busy=false;
      for(const control of controls)control.disabled=false;
      if(sequence)updateRoster();
      if(ok)arm();
    }
  }
  if(sequence)sequence.onFact(id=>{
    if(busy)return 'Wait for the invitation to finish loading.';
    setup();
    room.open=true;
    range.choose(id);
    return '';
  });
  history.onchange=()=>history.value?request(history.value):setup();
  ui('preview').onclick=()=>request('',{selection:read()});
  ui('adjust').onclick=setup;
  ui('refresh').onclick=()=>request(active);
  go.onclick=()=>{
    if(active)return request(active,{intent:review.action,reviewed:review.reviewed});
    if(!ticket||ticket.selection!==read()){setup();note.textContent='Preview these changes first.';return;}
    return request('',ticket);
  };
  room.addEventListener('toggle',arm);
  document.addEventListener('visibilitychange',arm);
  window.addEventListener('pagehide',()=>clearTimeout(timer));
  const open=/^#writing-room=([a-f0-9-]{36})(?:\/([0-4]))?$/u.exec(location.hash);
  if(open){
    room.open=true;
    void request(open[1]).then(()=>{
      if(!sequence||!open[2]||active!==open[1])return;
      const card=ui('replies').children[Number(open[2])];
      if(!card)return;
      card.focus({preventScroll:true});
      card.scrollIntoView({block:'start'});
      window.history.replaceState(null,'',location.pathname+location.search+open[0]);
    });
  }
  else if(sequence&&location.hash==='#writing-room')room.open=true;
  else if(replace){
    const range=/^#words-(\d{1,5})-(\d{1,5})$/u.exec(location.hash);
    const firstSource=sources[0];
    if(range){
      const start=Number(range[1]),end=Number(range[2]);
      if(start<end&&end<=firstSource.full.length&&end-start<=1500){
        firstSource.text.setSelectionRange(start,end);
        choose(firstSource);
        room.scrollIntoView({block:'start'});
      }
    }else if(location.hash==='#writing-room')room.open=true;
  }
}
