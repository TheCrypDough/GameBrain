import {cameraAnchor,cameraFacts,cameraProposal} from './crew-key.mjs';
import {monitor} from './frame.mjs';
import {gates,uuid} from './model.mjs';

export function crewPanel({root,info,edit,selection,stop,change,notice,drawings}){
  const get=id=>root.querySelector('[data-camera="'+id+'"]');
  const desk=get('desk'),base=root.dataset.root,crew=info.review.camera;
  const layer=get('layer'),question=get('question'),result=get('feedback');
  const display=text=>{result.textContent=text;};
  const pair=[get('original'),get('preview')],fields=get('people'),run=get('run');
  const paint=monitor();
  let source,frame,plane,questionFrame,facts,request,pending=false,leaving=false;
  let preview,handle=0,position=0;
  const same=()=>!crew?.take||selection()?.id===crew.take;
  const saved=()=>!!selection()&&!edit.dirty();
  const compatible=()=>same()&&(!crew?.take||saved());
  const hasReply=()=>!!crew?.runs.length&&compatible();
  const el=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};

  function stopPlayer(){
    cancelAnimationFrame(handle);handle=0;get('play').textContent='Play';
  }
  function show(time){
    position=time;
    get('scrub').value=time;
    get('at').textContent='Frame '+time;
    paint(pair[0],source,drawings,time);
    paint(pair[1],preview,drawings,time);
  }
  function movie(){
    if(handle)return stopPlayer();
    const start=performance.now(),first=position===source.frames-1?0:position;
    get('play').textContent='Pause';
    const play=now=>{
      const n=(first+Math.floor((now-start)*source.fps/1000))%source.frames;
      if(n!==position)show(n);
      handle=requestAnimationFrame(play);
    };
    play(start);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPlayer();});
  get('play').onclick=movie;
  get('scrub').oninput=()=>{stopPlayer();show(get('scrub').valueAsNumber);};
  get('jump').onclick=()=>{stopPlayer();show(frame);};

  function calculate(){
    stopPlayer();
    const selected=crew.runs[+run.value].people.flatMap(row=>row.settings);
    const keep=selected.filter((_,i)=>get('option-'+i).checked);
    // A missing or independently retried specialist must not drop a fixed
    // setting in the brief. Label these separately from agent replies.
    const extra=crew.fixed.filter(option=>!selected.some(r=>r.control===option.control));
    keep.push(...extra);
    get('held').textContent=extra.length?'Also fixed by you · '+extra.map(r=>r.label+' · '+r.text).join(' / '):'';
    let ready=false;
    try{
      const {proposal,changes,hasKey}=cameraProposal(source,frame,plane,keep);
      preview=proposal;
      ready=changes.length>0;
      get('diff').textContent=ready?(hasKey?'Replace':'Add')+' key '+frame+' · '+changes.join(' · '):
        'The chosen settings leave the original camera in place.';
    }catch(error){
      preview=source;get('diff').textContent=error.message;
    }
    get('apply').disabled=!ready;
    show(position);
  }
  function fill(){
    let count=0;
    fields.replaceChildren(...crew.runs[+run.value].people.map(row=>{
      const group=el('fieldset','');
      group.append(el('legend',row.name));
      for(const item of row.settings){
        const box=document.createElement('input'),label=el('label','');
        box.type='checkbox';box.dataset.camera='option-'+count++;
        box.checked=true;box.disabled=item.held;box.onchange=calculate;
        label.append(box,el('span',item.label+' · '+item.text+(item.held?' · Fixed by you':'')));
        group.append(label);
      }
      for(const note of row.notes)group.append(el('p',note.label+' · '+note.text));
      return group;
    }));
    calculate();
  }
  run.onchange=fill;
  get('clear').onclick=()=>{
    for(const control of fields.querySelectorAll('input:not(:disabled)'))control.checked=false;
    calculate();
  };
  get('apply').onclick=()=>{
    stopPlayer();
    if(!hasReply()||source!==edit.state().shot||!preview)return display('Reopen the team from this saved shot.');
    if(change((shot,_,state)=>{
      shot.camera=structuredClone(preview.camera);state.track=-1;state.frame=frame;
    })){
      desk.close();notice('Trying a camera key at frame '+frame+'. Play through it. Undo to compare or save a new take.');
    }
  };

  function compose(){
    facts=null;
    try{
      if(!saved())throw new Error('Save this shot to prepare an assignment.');
      if(!layer.value)throw new Error('Pick a visible reference plane.');
      facts=cameraFacts(source,questionFrame,+layer.value);
      get('facts').textContent=facts;
    }catch(error){get('facts').textContent=error.message;}
    const left=420-1-(facts?.length??0)-question.value.trim().length;
    get('room').textContent=facts?(left<0?'Shorten by '+(-left):left+' characters left'):'';
    get('go').disabled=!facts||left<0||!question.value.trim()||pending;
  }
  layer.onchange=question.oninput=()=>{display('');compose();};
  get('go').onclick=async()=>{
    if(pending||!saved()||source!==edit.state().shot||!facts||!question.value.trim())return;
    const keep=['x','y','focus','soft'].filter(prop=>get(prop).checked);
    const id=selection().id,plan={frame:questionFrame,layer:+layer.value,question:question.value.trim(),facts,keep};
    const intent=id+JSON.stringify(plan);
    if(intent!==request?.intent)request={intent,payload:{request:crypto.randomUUID(),...plan}};
    pending=true;desk.inert=true;stopPlayer();display('Preparing the camera assignment…');
    try{
      const response=await fetch(base+'/multiplane/'+id+'/crew',{method:'POST',signal:AbortSignal.timeout(25000),
        headers:{accept:'application/json'},body:new URLSearchParams({data:JSON.stringify(request.payload)})});
      if(response.redirected||response.status===401)throw new Error('Sign in again before preparing this assignment.');
      const data=await response.json();
      if(!response.ok||!uuid(data.id)||data.request!==request.payload.request)throw new Error(data.error||'Check the saved frame and try again.');
      leaving=true;location.assign(base+'/workspace/'+data.id);
    }catch(error){leaving=false;display(error.message);}
    finally{pending=false;desk.inert=false;compose();}
  };
  window.addEventListener('beforeunload',event=>{
    if(!leaving&&(pending||question.value.trim())){event.preventDefault();event.returnValue=true;}
  });
  window.addEventListener('pageshow',()=>{leaving=false;});
  desk.oncancel=event=>{if(pending)event.preventDefault();};
  desk.onclose=stopPlayer;
  get('close').onclick=()=>desk.close();

  function update(){
    get('open').textContent=hasReply()?'Compare crew move':crew?.take&&!compatible()?'Camera assignment':'Direct this frame';
  }
  function land(){
    if(crew?.take&&same())edit.seek(crew.frame);
  }
  get('open').onclick=()=>{
    stop();stopPlayer();display('');
    const state=edit.state();
    const remember=source===state.shot&&layer.value?+layer.value:null;
    source=state.shot;questionFrame=state.frame;
    frame=crew?.take&&same()?crew.frame:state.frame;
    plane=crew?.take&&same()?crew.layer:state.track;
    const eligible=at=>source.layers.flatMap((row,i)=>{
      try{cameraAnchor(source,at,i);return [i];}catch{return [];}
    });
    const visible=eligible(questionFrame);
    layer.replaceChildren(...visible.map(i=>new Option(source.layers[i].name+' · '+source.layers[i].depth+' cm',i)));
    if(visible.includes(remember))layer.value=remember;
    else if(visible.includes(state.track))layer.value=state.track;
    else if(visible.includes(plane))layer.value=plane;
    if(!crew?.take&&!visible.includes(plane))plane=visible[0];
    if(!visible.includes(remember))for(const prop of ['x','y','focus','soft'])get(prop).checked=false;
    const target=get('source');
    target.hidden=!crew?.take||compatible();
    if(!target.hidden)target.href=base+'/multiplane/'+crew.take+'?notes='+info.review.crew.id;
    get('crew').hidden=!crew;
    if(crew)get('crew').href=base+'/workspace/'+info.review.crew.id;
    const ready=hasReply()&&plane!==undefined;
    get('review').hidden=!ready;
    get('ask').open=!ready;
    get('where').textContent=(selection()?'Take '+selection().version:'New shot')+' · Current frame '+questionFrame+
      (ready?' · Crew key '+frame+' · '+source.layers[plane].name:'');
    get('limits').textContent=!compatible()?'These replies belong to another saved state. Reopen it to compare.':
      !crew?'':!crew.runs.length?'Awaiting camera replies. Check the assignment.':
      !ready?'Choose a visible plane with room for a camera key.':
      !crew.take?'General camera study. The team did not see this frame. Trying settings on the current shot.':'';
    if(ready){
      run.replaceChildren(...crew.runs.map((row,i)=>new Option('Reply '+(crew.runs.length-i)+' · '+row.people.length+' of 4',i)));
      const [w,h]=gates[source.size];
      for(const canvas of pair){canvas.width=w;canvas.height=h;}
      position=frame;get('scrub').max=source.frames-1;
      fill();
    }
    compose();desk.showModal();desk.scrollTop=0;
  };
  return {land,update};
}
