import {bindCanvasLines} from './canvas-lines-client.mjs';
import {frameTime} from '../frame-notes/notes.mjs';
import {mountDesk} from './moment-desk.mjs';
import {openingDesk} from './first-client.mjs';
import {scenePanel} from '../manuscript/crew-client.mjs';
import {momentDraft,momentScene} from './sketch.mjs';
import {downloadDraft} from './draft-file.mjs';

// Reference only. A replay never fills the draft or changes the held
// picture. Seek inside the frame so 24 fps boundaries round consistently.
function watchMark(ref){
  const video=ref.querySelector('video'),replay=ref.querySelector('[data-see-mark]');
  const notice=ref.querySelector('[role=status]'),audio=ref.querySelector('[data-mark-sound]');
  const frame=Number(ref.dataset.frame),duration=Number(ref.dataset.frames)/24;
  const held=frameTime({duration,fps:24},frame),end=(frame+1)/24;
  const label=replay.textContent;
  let playing=false,token=0,timer;
  function stop(){
    ++token;
    cancelAnimationFrame(timer);
    playing=false;
    video.pause();
    replay.textContent=label;
  }
  function hold(message=''){
    stop();
    notice.textContent=message;
    if(!video.error&&video.readyState)video.currentTime=held;
  }
  function ready(){
    hold();
    replay.disabled=false;
    if(audio)audio.disabled=false;
  }
  function failed(){
    stop();
    replay.disabled=true;
    if(audio)audio.disabled=true;
    notice.textContent='The movie could not open. You can still write from the shot directions.';
  }
  function watch(){
    if(!playing)return;
    if(video.currentTime>=end-1/120)return hold();
    timer=requestAnimationFrame(watch);
  }
  replay.onclick=()=>{
    if(playing)return hold();
    const session=++token;
    playing=true;
    notice.textContent='';
    replay.textContent='Hold at F'+frame;
    video.currentTime=Math.max(0,end-2);
    video.play().then(()=>{
      if(token===session)watch();
    }).catch(()=>{
      if(token===session)hold('Playback did not start. Try again or use the shot directions.');
    });
  };
  if(audio)audio.onclick=()=>{
    video.muted=!video.muted;
    audio.textContent=video.muted?'Sound off':'Sound on';
    audio.setAttribute('aria-pressed',String(!video.muted));
  };
  video.onloadedmetadata=ready;
  video.onerror=failed;
  video.onended=()=>hold();
  video.onpause=()=>{if(playing&&video.paused)hold()};
  if(video.error)failed();
  else if(video.readyState)ready();
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)hold()});
  window.addEventListener('pagehide',()=>{if(playing)hold()});
  document.addEventListener('click',event=>{if(playing&&!ref.contains(event.target))hold()},true);
}
const ref=document.querySelector('[data-film-mark]');
if(ref)watchMark(ref);

// A comparison belongs to the specific discussion we saw. Never add the
// inputs to FormData, the next brief, a different proposal or model context.
function editReading(form,el,outcomes,sync){
  const panel=el('rewrite'),note=el('edit-note'),reset=el('reset');
  const inputs=[...panel.querySelectorAll('[data-rewrite]')];
  const copies=new Map();
  let current,source;
  const read=()=>Object.fromEntries(inputs.map(field=>[field.dataset.rewrite,field.value.trim()]));
  const revise=(words,film)=>outcomes({...words,title:'',actor:'',want:'',film});
  const revised=()=>revise(read(),source.film);
  const draft=()=>({...revised(),setting:form.elements.setting.value});
  function download(lines,status){
    try{
      downloadDraft(lines,'gamebrain-my-version.json');
      status.textContent='Check Downloads for gamebrain-my-version.json. Open it on either writing desk.';
    }catch(error){status.textContent=error.message}
  }
  function refresh(){
    let message='';
    el('file').disabled=true;
    try{
      const lines=momentDraft(draft());
      el('file').disabled=false;
      if(inputs.some(field=>!field.value.trim()))throw new Error('Finish the opening, both actions and both outcomes to play. You can save a draft copy now.');
      momentScene(lines);
    }catch(error){message=error.message}
    note.toggleAttribute('data-invalid',!!message);
    note.textContent=message||'Film follows '+(source.film==='left'?'A':'B')+'. Try both choices after Skip.';
    reset.disabled=!copies.has(current);
  }
  function show(){
    const copy=copies.get(current)?.words||source;
    for(const field of inputs)field.value=copy[field.dataset.rewrite];
    refresh();
  }
  panel.onkeydown=event=>{
    if(event.key!=='Enter'||event.isComposing||event.target.tagName!=='INPUT')return;
    event.preventDefault();
    inputs[inputs.indexOf(event.target)+1].focus();
  };
  panel.oninput=()=>{
    const words=read();
    if(Object.keys(words).every(key=>source[key]===words[key]))copies.delete(current);
    else copies.set(current,{words,film:source.film,setting:form.elements.setting.value});
    refresh();
    sync();
  };
  reset.onclick=()=>{
    if(!copies.has(current)||!confirm('Discard your changes to this version? The writing desk stays as it is.'))return;
    copies.delete(current);
    show();
    sync();
    inputs[0].focus();
  };
  el('file').onclick=()=>download(draft(),note);
  const keyFor=data=>data.id+'/'+data.reviewed;
  // Only keep the creator's edits between readings. An empty edit follows
  // the selected action, even if the designer's button changes later.
  const reactions=new Map();
  const heard=data=>reactions.get(keyFor(data));
  function reaction(part,data,path,letter,action){
    const key=path+'Reply',original=data.proposal.fields[key];
    const heading=document.createElement('small'),line=document.createElement('p');
    const details=document.createElement('details'),summary=document.createElement('summary');
    const label=document.createElement('label'),input=document.createElement('textarea');
    const actions=document.createElement('span'),before=document.createElement('p');
    before.textContent='Crew reaction · '+original;
    summary.textContent='Edit reaction '+letter;
    details.dataset.reaction=path;
    label.textContent='Reaction after '+letter;
    input.rows=3;
    input.autocomplete='off';
    input.maxLength=form.elements.namedItem(key).maxLength;
    input.placeholder='Repeat the action';
    const previous=heard(data)?.[key];
    if(previous&&!previous.text.trim())previous.action=action;
    input.value=previous?.text??original;
    label.append(input);
    actions.className='ms-line';
    const option=(title,value)=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='quiet';
      button.textContent=title;
      button.onclick=()=>{
        input.value=value;
        change();
        input.focus({preventScroll:true});
      };
      actions.append(button);
      return button;
    };
    const actionButton=option('Use action '+letter,'');
    const restore=option('Restore crew reaction',original);
    function reflect(){
      const words=input.value.trim();
      heading.textContent=!words?'Now · Action '+letter:words===original?'Now · Crew reaction':'Now · Your edit';
      line.textContent=words||action;
      actionButton.disabled=!words;
      before.hidden=restore.disabled=words===original;
    }
    function change(){
      const copy=heard(data)??{};
      if(input.value.trim()===original)delete copy[key];
      else copy[key]={text:input.value,action:input.value.trim()?'':action};
      if(Object.keys(copy).length)reactions.set(keyFor(data),copy);
      else reactions.delete(keyFor(data));
      reflect();
    }
    input.oninput=change;
    reflect();
    details.append(summary,before,label,actions);
    part.append(heading,line,details);
  }
  return {
    reaction,
    applyReactions(data,lines){
      for(const path of ['left','right']){
        const key=path+'Reply',edit=heard(data)?.[key];
        if(edit)lines[key]=edit.text.trim()||lines[path];
      }
    },
    unfilledReactions:()=>[...reactions.values()].some(copy=>Object.entries(copy).some(([key,{text,action}])=>
      form.elements.namedItem(key).value.trim()!==(text.trim()||action))),
    // Local words must stay recoverable even when the crew's permission or
    // evidence has changed. No replay, fill or fresh request from this list.
    recover(data){
      const list=el('copies');
      list.replaceChildren();
      for(const [key,copy] of reactions){
        if(data?.proposal&&key===keyFor(data))continue;
        const words=['leftReply','rightReply'].flatMap((name,i)=>copy[name]?
          ['AB'[i]+' · '+(copy[name].text.trim()||'Repeat action '+'AB'[i])]:[]);
        if(!words.length)continue;
        const details=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('p');
        summary.textContent='Your earlier reaction · '+words[0].slice(0,52);
        body.className='prose';
        body.textContent=words.join('\n');
        details.append(summary,body);
        list.append(details);
      }
      for(const [key,{words,film,setting}] of copies){
        if(data?.proposal&&key===keyFor(data))continue;
        const details=document.createElement('details'),summary=document.createElement('summary');
        summary.textContent='Earlier copy · '+(words.opening||words.left||'Unfinished opening');
        const body=document.createElement('p'),button=document.createElement('button'),status=document.createElement('p');
        body.className='prose';
        body.textContent=['left','right'].map((path,i)=>'AB'[i]+' · '+words[path]+' → '+words[path+'Value']).join('\n');
        button.type='button';
        button.className='quiet';
        button.textContent='Save earlier draft copy';
        status.setAttribute('role','status');
        button.onclick=()=>download({...revise(words,film),setting},status);
        details.append(summary,body,button,status);
        list.append(details);
      }
      list.hidden=!list.children.length;
    },
    display(data,visible){
      panel.hidden=!visible;
      if(!visible)return;
      const key=keyFor(data);
      if(key===current)return;
      current=key;
      source=data.proposal.fields;
      show();
    },
    invalid:()=>note.hasAttribute('data-invalid'),
    revised,
    unfilled:()=>[...copies.values()].some(({words})=>Object.entries(words).some(([key,text])=>
      form.elements.namedItem(key).value.trim()!==text))
  };
}

// Copy a deliberate snapshot. Changes to the rehearsal after this point
// must not alter the separate, reviewable text the team will receive.
function fixedTurn(form,crew){
  const panel=form.querySelector('[data-fixed-turn]');
  if(!panel||!crew)return;
  const field=k=>form.elements.namedItem(k);
  const get=key=>panel.querySelector('[data-'+key+']');
  const actions=get('fixed-actions'),outcomes=get('fixed-outcomes');
  const ready=get('prepare-pairs'),status=panel.querySelector('[role=status]');
  const pair=(a,b)=>[field(a).value.trim(),field(b).value.trim()];
  const same=([a,b])=>a.normalize('NFKC').toLowerCase()===b.normalize('NFKC').toLowerCase();
  const render=([a,b])=>'A · '+(a||'Not written')+'\nB · '+(b||'Not written');
  const fixedKeys=['opening','clue','left','right','leftValue','rightValue'];
  function update(){
    const [opening,clue]=pair('opening','clue'),moves=pair('left','right'),changes=pair('leftValue','rightValue');
    panel.hidden=false;
    get('show-actions').textContent=render(moves);
    get('show-outcomes').textContent=render(changes);
    const error=!opening||!clue?'Write the opening and clue first.':
      !actions.checked&&!outcomes.checked?'Choose the actions, the world changes or both.':
      actions.checked&&(!moves.every(Boolean)||same(moves))?'Write two different actions before copying them.':
      outcomes.checked&&(!changes.every(Boolean)||same(changes))?'Write two different world changes before copying them.':'';
    ready.disabled=Boolean(error);
    status.textContent=error||'Review a copy before sending. Later payoffs, character notes and timing stay here.';
    if(error)return;
    return {text:opening+'\n\n'+clue,values:{
      ...(actions.checked&&{left:moves[0],right:moves[1]}),
      ...(outcomes.checked&&{leftValue:changes[0],rightValue:changes[1]})
    }};
  }
  function clear(){
    actions.checked=outcomes.checked=false;
    update();
  }
  form.addEventListener('input',event=>{
    if(fixedKeys.includes(event.target.name))update();
  });
  // Some editor actions populate the draft without browser input events.
  form.addEventListener('draftreplacement',clear);
  form.addEventListener('deskready',update);
  panel.addEventListener('toggle',()=>{if(panel.open)update();});
  actions.onchange=outcomes.onchange=update;
  get('edit-outcomes').onclick=()=>{
    form.querySelector('[data-continuity]').open=true;
    field(field('leftValue').value.trim()&&!field('rightValue').value.trim()?'rightValue':'leftValue').focus();
  };
  ready.onclick=()=>{
    if(form.inert||form.querySelector('[type=submit]:disabled'))return;
    const copy=update();
    if(!copy)return;
    if(form.querySelector('[data-crew-compose]').hidden){
      form.querySelector('[data-crew]').open=true;
      form.querySelector('[data-crew-again]').focus();
      status.textContent='Return to the brief to prepare a new copy.';
      return;
    }
    status.textContent=crew.copy(copy.text,'Keep the viewpoint. Show what each choice costs and what changes later.',undefined,copy.values)?
      'Copied to a separate brief. Later edits here stay on the rehearsal. Nothing sent.':'Your existing brief is unchanged.';
  };
  clear();
}

mountDesk(()=>import('../rooms/story-stage.mjs').then(module=>module.stageWalk),
  (...args)=>{
    const crew=scenePanel(...args,editReading);
    bindCanvasLines(args[0],crew);
    fixedTurn(args[0],crew);
    return crew;
  },openingDesk);
