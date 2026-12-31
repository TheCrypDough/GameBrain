import {lockedQuestion} from './word-lock.mjs';

function requestTeam(panel,get,load){
  const form=get('ask');
  if(!form)return;
  const seats=[...form.querySelectorAll('[data-line-seat]')],send=get('send'),share=get('words'),status=get('sent');
  const terms=get('terms'),again=get('again');
  const original=terms&&JSON.parse(terms.dataset.original),base=get('writing')?.textContent;
  function review(){
    const chosen=seats.filter(el=>el.checked);
    if(!share){send.disabled=!chosen.length;return;}
    share.disabled=!chosen.some(el=>el.hasAttribute('data-line-writer'));
    if(share.disabled)share.checked=false;
    get('lock').hidden=!share.checked;
    const question=lockedQuestion(original,base,share.checked?terms.value:'');
    get('problem').textContent=question?'':'Use up to three different items of 36 characters each from your saved lines.';
    terms.setAttribute('aria-invalid',String(!question));
    get('writing').textContent=question??base;
    send.disabled=!chosen.length||!question;
    get('basic').hidden=share.checked;
    get('writing').hidden=!share.checked;
  }
  for(const button of form.querySelectorAll('[data-line-preset]'))button.onclick=()=>{
    if(seats[0].disabled)return;
    const group=button.dataset.linePreset;
    for(const seat of seats)seat.checked=group==='all'||!seat.hasAttribute(group==='sound'?'data-line-writer':'data-line-audio');
    review();
  };
  if(terms)terms.oninput=review;
  form.onchange=review;
  review();
  form.onsubmit=async event=>{
    event.preventDefault();
    if(send.disabled)return;
    const body=new URLSearchParams(new FormData(form));
    body.set('brief',get(share?.checked?'writing':'basic').textContent);
    for(const el of [send,...seats,share,terms].filter(Boolean))el.disabled=true;
    status.textContent='Preparing the mission…';
    try{
      const response=await fetch(form.action,{method:'POST',redirect:'error',headers:{Accept:'application/json'},body});
      const data=await response.json();
      if(!response.ok||!data.id)throw Error(data.error||'Check the selected roles and the Plan scope.');
      const mission=document.createElement('a');
      mission.href=panel.dataset.project+'/missions/'+data.id;
      mission.target='_blank';
      mission.rel='noopener';
      mission.textContent=send.textContent.includes('YOLO')?'Open mission ↗':'Review and approve ↗';
      status.replaceChildren(mission);
      if(data.nextId){
        again.hidden=false;
        again.onclick=()=>{
          again.hidden=true;
          form.elements.namedItem('id').value=data.nextId;
          if(share){share.checked=false;terms.value='';terms.disabled=false;}
          for(const el of seats)el.disabled=false;
          review();
          seats[0].focus();
        };
      }
      await load('mission.'+data.id);
    }catch(error){
      status.textContent=error instanceof TypeError||error instanceof SyntaxError?
        'Check your connection and look for the mission in Canvas before retrying.':error.message;
      if(terms)terms.disabled=false;
      for(const el of seats)el.disabled=false;
      review();
    }
  };
}

export function inviteWriters(desk,editor){
  const panel=desk.querySelector('[data-line-team]');
  const get=key=>panel.querySelector('[data-line-'+key+']');
  const edit=key=>desk.querySelector('[data-dt-'+key+']');
  const names=['prompt','found','missed'],fields=names.map(edit);
  const test=get('test'),room=desk.querySelector('[data-dt]');
  const listen=get('listen'),trying=get('trying'),stageTiming=get('stage');
  let stop,copy;
  const undo=[];
  function stopTest(){
    stop?.();
    stop=null;
    test.hidden=true;
    if(trying)trying.textContent='';
  }
  function stage(values){
    for(const [i,v] of values.entries())fields[i].value=v;
    fields[0].dispatchEvent(new Event('input'));
  }
  function use(index){
    if(!copy)return;
    const previous=fields.map(el=>el.value);
    const values=names.map((k,i)=>index===undefined||index===i?copy[k]:previous[i]);
    if(!values.every((value,i)=>value===previous[i])){
      undo.push(previous);
      if(undo.length>32)undo.shift();
      stage(values);
    }
    get('used').hidden=false;
    get('revert').disabled=!undo.length;
  }
  for(const el of fields)el.addEventListener('input',event=>{
    if(event.isTrusted){undo.length=0;get('used').hidden=true;}
  });
  get('read').onclick=()=>{
    room.open=true;
    fields[0].focus();
    fields[0].scrollIntoView({block:'center'});
  };
  get('revert').onclick=()=>{
    if(undo.length)stage(undo.pop());
    if(!undo.length)get('used').hidden=true;
  };
  get('all').onclick=()=>use();
  for(const button of panel.querySelectorAll('[data-line-take]'))button.onclick=()=>use(+button.dataset.lineTake);
  get('play').onclick=()=>{
    stopTest();
    if(!copy)return;
    if(edit('try').disabled){
      get('status').textContent='Place a point in your editor to try the choice.';
      return;
    }
    test.hidden=false;
    stop=editor.tryWords(test,copy);
    test.scrollIntoView({block:'nearest'});
    test.querySelector('[data-dot-start]').focus({preventScroll:true});
  };
  function audition(proposal){
    stopTest();
    test.hidden=false;
    stop=editor.listen(test,proposal);
    if(!stop){
      test.hidden=true;
      trying.textContent='Open the saved version to try this suggestion.';
      return;
    }
    trying.textContent=proposal?'B · '+proposal.label:'A · Your saved choice with sound.';
    test.scrollIntoView({block:'nearest'});
    test.querySelector('[data-dot-start]').focus({preventScroll:true});
  }
  function timing(proposal){
    if(!listen)return;
    listen.hidden=!proposal;
    get('staged').textContent='';
    get('a').onclick=()=>audition();
    get('b').textContent=proposal?.muted?'B · Try on mute':'B · Try timing';
    get('b').onclick=()=>audition(proposal);
    stageTiming.hidden=!proposal?.range;
    stageTiming.onclick=()=>{
      stopTest();
      if(!proposal?.range)return;
      const used=editor.useTiming(proposal.range);
      get('staged').textContent=used?'Timing staged. Use Undo in the editor to go back. Save a version to keep it.':
        'Your timing or pins already changed. Keep them, undo the changes or save and ask again.';
      if(used){
        room.open=true;
        edit('undo').focus();
        edit('overlay').scrollIntoView({block:'center'});
      }
    };
  }
  panel.addEventListener('toggle',()=>{if(!panel.open)stopTest();});
  room.addEventListener('play',stopTest,true);
  if(listen)edit('undo').addEventListener('click',()=>{get('staged').textContent='';});
  room.addEventListener('input',event=>{
    if(edit('x')===event.target||edit('y')===event.target)stopTest();
  });
  room.addEventListener('click',event=>{
    if(event.target.closest('[data-dt-overlay],[data-dt-hide],[data-dt-restore],[data-dt-fill],[data-dt-undo]'))stopTest();
  });

  function show(replies,index){
    stopTest();
    const reply=replies[index];
    copy=reply.copy;
    timing(reply.listen);
    for(const [i,button] of [...get('people').children].entries())button.setAttribute('aria-pressed',String(i===index));
    get('who').textContent=reply.author;
    get('via').textContent=reply.via??'';
    get('message').hidden=!!copy;
    get('message').textContent=copy?'':reply.body;
    get('alternative').hidden=!copy;
    for(const [i,span] of [...panel.querySelectorAll('[data-line-text]')].entries())span.textContent=copy?.[names[i]]??'';
  }
  thread(panel,get,show,()=>{stopTest();copy=null;});
}

export function inviteCamera(panel,compare){
  const get=k=>panel.querySelector('[data-line-'+k+']');
  function show(replies,index){
    const reply=replies[index];
    for(const [i,button] of [...get('people').children].entries())button.setAttribute('aria-pressed',String(i===index));
    get('who').textContent=reply.author;
    get('via').textContent=reply.via??'';
    get('message').textContent=reply.body;
    get('alternative').hidden=!reply.framing;
    get('apply').onclick=()=>compare(reply);
  }
  thread(panel,get,show,()=>{});
}

function thread(panel,get,show,clear){
  let pending,token=panel.dataset.token;
  function render(post){
    clear();
    token=post?.token;
    get('post').hidden=!post;
    get('original').textContent=post?.body??'';
    for(const key of ['older','newer']){
      const nav=get(key);
      nav.hidden=!post?.[key];
      nav.onclick=()=>load(post[key]);
    }
    get('mission').hidden=!post?.mission;
    if(post?.mission)get('mission').href=panel.dataset.project+'/missions/'+post.mission;
    const replies=post?.replies??[];
    const count=replies.length;
    get('total').textContent=count?' · '+count+(count===1?' reply':' replies'):'';
    get('answers').hidden=!count;
    get('people').replaceChildren(...replies.map(({author},index)=>{
      const b=document.createElement('button');
      b.className='quiet';b.type='button';b.textContent=author;
      b.onclick=()=>show(replies,index);
      return b;
    }));
    get('status').textContent=count?'':post?.mission?'No shared replies yet. Check the mission or return here after it finishes.':
      post?'This note is saved in Canvas.':'No discussion yet.';
    if(count)show(replies,Math.max(0,replies.findIndex(row=>row.copy||row.framing||row.listen)));
  }
  async function load(next){
    const turn=pending=Symbol();
    get('status').textContent='Checking for replies…';
    try{
      const url=panel.dataset.endpoint+(next?'?discussion='+encodeURIComponent(next):'');
      const response=await fetch(url,{headers:{Accept:'application/json'},redirect:'error'});
      const data=await response.json();
      if(turn!==pending)return;
      if(!response.ok)throw Error(data.error||'Open this version again to review its discussion.');
      render(data.post);
    }catch(error){
      if(turn===pending)get('status').textContent=error.message;
    }
  }
  get('update').onclick=()=>load(token);
  requestTeam(panel,get,load);
  load(token);
}
