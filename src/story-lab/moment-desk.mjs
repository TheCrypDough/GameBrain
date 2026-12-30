import {firstLines,momentScene,momentFields,continuityFields,selectedCut} from './sketch.mjs';
import {publicScene,storyChecks} from './scene.mjs';
import {player} from './player.mjs';
import {fps,endFrame,begin,skip} from './rehearsal.mjs';
import {draftFiles} from './draft-file.mjs';

const hints={
  opening:['Opening','Start with a detail a camera could catch. Save the explanation for later.'],
  clue:['Clue','What single detail would change your mind? Give it to someone who skipped the opening, too.'],
  left:['Action A','Use a verb. Make the character do something the audience can picture.'],
  right:['Action B','A second action should let the player pursue a different goal.'],
  leftLater:['After A','Jump ahead. What does the character have to live with now?'],
  rightLater:['After B','Compare the two futures. Would a player notice which choice they made?'],
  reminder:['After Skip','A player missed the opening. What do they need to know before deciding?'],
  leftValue:['A changes the world','Name what is true from this point on. Show it later in After A.'],
  rightValue:['B changes the world','What can happen now that cannot happen after A?']
};

export function mountDesk(loadWalk,connectCrew,connectOpening,exampleScene){
  const root=document.querySelector('[data-desk]'),find=key=>root.querySelector('[data-'+key+']');
  if(!root)return;
  const form=find('lines'),fields=form.elements,dialog=find('screen'),feedback=find('feedback');
  const playButtons=[...root.querySelectorAll('[data-try]')];
  const views=new Map(),names=Object.keys(firstLines),example=find('example-lines');
  const jumps=[...root.querySelectorAll('[data-jump]')];
  for(const button of jumps)button.onclick=()=>fields[button.dataset.jump].focus();
  let dirty=false,showing='opening',current,busy=false,saved=false;
  const cut=fields.openingCut,offer=find('cue-prepare');
  const read=()=>({...Object.fromEntries(momentFields.map(k=>[k,fields[k].value])),
    ...(cut.value&&{openingCut:cut.value})});
  find('cut-reset').onclick=()=>{
    cut.value='';
    cut.dispatchEvent(new Event('input',{bubbles:true}));
    cut.focus();
  };

  function refresh(key){
    if(Object.hasOwn(hints,key))showing=key;
    if(offer){
      offer.hidden=!fields.opening.value.trim()||!fields.clue.value.trim();
      if(key==='opening'||key==='clue')find('cue-status').textContent=
        'Start a brief for six specialists with just these two lines. Review it before sending.';
    }
    const at=selectedCut(cut.value);
    cut.setCustomValidity(cut.value&&!at?'Use frame 12 through 360, or clear the field.':'');
    find('cut-label').textContent=at?(at/fps).toFixed(2)+' s · frame '+at:cut.value?'Check frame':'Automatic';
    find('track').hidden=false;
    const data=read(),ready=names.filter(k=>data[k].trim()).length;
    const cues=continuityFields.filter(k=>data[k].trim()).length;
    find('continuity-count').textContent=cues?cues+(cues===1?' cue':' cues'):'Optional';
    const [label,lesson]=hints[showing];
    for(const button of jumps){
      const k=button.dataset.jump;
      button.setAttribute('aria-current',String(showing===k));
      button.classList.toggle('written',Boolean(data[k].trim()));
    }
    find('caption').textContent=label;
    find('monitor').textContent=data[showing].trim()||(showing==='opening'?'Your opening goes here.':label);
    find('lesson').textContent=lesson;
    find('title').textContent=data.title.trim()||'First cut';
    find('duration').textContent=ready+' of 6';
    if(ready===6)try{
      const scene=momentScene(data);
      find('duration').textContent=(endFrame(scene)/fps).toFixed(1)+' s · Film '+(data.film==='left'?'A':'B');
      if(!feedback.textContent)feedback.textContent=storyChecks(scene).warnings.join(' ');
    }catch(error){feedback.textContent=error.message}
  }
  function changed(key){
    dirty=true;
    find('file-note').textContent='';
    find('export-note').textContent='';
    feedback.textContent='';
    refresh(key);
  }
  function monitor(field){
    const key=field.dataset.rewrite;
    if(!key)return refresh(field.name);
    // This line comes from a comparison copy. Keep the desk's navigation,
    // completion count and save state separate until the creator fills it.
    const [label,lesson]=hints[key];
    find('track').hidden=true;
    find('title').textContent='My version';
    find('monitor').textContent=field.value.trim()||label;
    find('caption').textContent=label;
    find('duration').textContent='Comparison';
    find('lesson').textContent=lesson;
  }
  form.addEventListener('focusin',event=>monitor(event.target));
  form.addEventListener('input',event=>{
    if(event.target.name)changed(event.target.name);
    else if(event.target.dataset.rewrite)monitor(event.target);
  });
  form.addEventListener('invalid',event=>{const parent=event.target.closest('details');if(parent)parent.open=true},true);
  window.addEventListener('beforeunload',event=>{
    if(dirty||(!saved&&(prepare?.leaving()||look?.leaving()))){event.preventDefault();event.returnValue=true}
  });
  function populate(data){
    for(const k of momentFields)fields[k].value=data[k];
    cut.value=data.openingCut??'';
    changed('opening');
    form.dispatchEvent(new Event('draftreplacement'));
  }
  const demo={...Object.fromEntries(momentFields.map(k=>[k,''])),...firstLines,film:'left',setting:'cards'};
  example.onclick=()=>preview('film',true);
  find('keep-lines').onclick=()=>{
    if(dirty&&!confirm('Replace your work with the example?'))return;
    dialog.close();
    populate(demo);
    fields.opening.focus();
  };
  function copyBrief(text,note,aim=''){
    if(!text||busy||!prepare||form.inert||dialog.open)return;
    if(find('crew-compose').hidden){
      note.textContent='Return to the brief before copying new words.';
      find('crew').open=true;
      find('crew-again').focus();
      return;
    }
    const copied=prepare.copy(text,aim);
    note.textContent=copied?'Copied to the brief. No message sent.':'The existing brief is unchanged.';
  }
  const source=find('sources');
  if(source){
    const list=JSON.parse(source.dataset.sources),area=find('reference');
    const note=find('reading').querySelector('[role=status]');
    const starter=find('starter');
    source.onchange=()=>{
      const item=list[source.value];
      area.value=item.body;
      area.rows=item.starter?8:4;
      area.setSelectionRange(0,0);
      area.scrollTop=0;
      note.textContent='';
      if(starter)starter.hidden=!item.starter;
    };
    const experiment=list.findIndex(item=>Number.isInteger(item.experiment)&&location.hash==='#experiment-'+item.experiment);
    if(experiment!==-1){
      source.selectedIndex=experiment;
      source.onchange();
      find('reading').open=true;
      source.focus();
    }else source.onchange();
    if(starter)find('prepare').onclick=()=>{
      const item=list[source.value];
      copyBrief(find('include-character')?.checked?item.withCharacter:item.starter,note);
    };
    find('use').onclick=()=>{
      const selected=area.value.slice(area.selectionStart,area.selectionEnd).trim();
      const target=find('target').value,crew=target==='crew',field=crew?find('crew-brief'):fields[target];
      if(!selected||selected.length>field.maxLength||!selected.isWellFormed()){
        note.textContent='Highlight up to '+field.maxLength+' characters in the reference.';
        return;
      }
      if(field.tagName==='INPUT'&&selected.includes('\n')){
        note.textContent='Highlight a single line for this action.';
        return;
      }
      if(crew)return copyBrief(selected,note);
      if(field.value.trim()&&!confirm('Replace that line with the selected words?'))return;
      field.value=selected;
      field.dispatchEvent(new Event('input',{bubbles:true}));
      field.focus();
      note.textContent='Copied to the rehearsal. Check the line before sharing.';
    };
  }
  function compose(){
    if(!form.reportValidity())return;
    try{return momentScene(read())}
    catch(error){feedback.textContent=error.message}
  }
  function lock(on){
    busy=on;
    root.setAttribute('aria-busy',String(on));
    const crew=find('crew');
    if(crew)crew.inert=on;
    for(const field of root.querySelectorAll('form input,form textarea,form button,form select,[data-use],[data-prepare],[data-example-lines],[data-look-open],[data-import],[data-export]'))
      if(!crew?.contains(field))field.disabled=on;
    if(!on)form.dispatchEvent(new Event('deskready'));
  }
  draftFiles(root,{read,replace:populate,dirty:()=>dirty,lock});
  dialog.addEventListener('close',()=>{current?.stop();current=null});
  find('close').onclick=()=>dialog.close();
  async function preview(mode,sample=false,suggestion=null,local=false,withOpening=false){
    if(busy||dialog.open)return;
    let scene;
    try{
      const start=withOpening?{opening:fields.opening.value,clue:fields.clue.value,openingCut:cut.value}:{};
      scene=suggestion?momentScene({...suggestion,...start,setting:fields.setting.value}):sample?momentScene(demo):compose();
    }catch(error){feedback.textContent=error.message;return}
    if(!scene)return;
    const setting=sample?'cards':fields.setting.value;
    find('keep-lines').hidden=!sample;
    const location=setting==='tide'?{set:JSON.parse(root.dataset.set)}:null;
    const slot=root.querySelector('[data-viewer="'+setting+'"]');
    try{
      lock(true);
      feedback.textContent='Preparing the rehearsal…';
      const walker=location?await loadWalk():null;
      for(const other of root.querySelectorAll('[data-viewer]'))other.hidden=slot!==other;
      dialog.querySelector('h2').textContent=(withOpening?'My opening · Crew scene · ':local?'My version · ':suggestion?'Crew proposal · ':'')+scene.title;
      dialog.showModal();
      dialog.scrollTop=0;
      if(!views.has(setting))views.set(setting,player(slot.querySelector('[data-stage]'),walker));
      current=views.get(setting);
      const audience=publicScene(scene,location);
      if(mode==='skip'){
        current.setup(audience,skip(audience,begin(audience,'play')));
        slot.querySelector(location?'[data-stage-picture]':'[data-choice=left]').focus({preventScroll:true});
      }else{
        current.setup(audience);
        slot.querySelector('[data-begin="'+mode+'"]').click();
      }
      feedback.textContent=storyChecks(scene).warnings.join(' ');
    }catch{
      if(dialog.open)dialog.close();
      feedback.textContent='Could not open this preview. Try Text on screen. Your lines are still here.';
    }finally{lock(false)}
  }
  for(const button of playButtons){
    button.onclick=()=>preview(button.dataset.try);
    button.disabled=false;
  }
  if(offer)find('cue-film').onclick=()=>{
    if(offer.hidden||busy||dialog.open||form.inert)return;
    if(!cut.validity.valid){
      find('cut').open=true;
      cut.reportValidity();
      return;
    }
    const copy=document.querySelector('[data-short-copy]');
    for(const key of ['opening','clue','openingCut']){
      const entry=document.createElement('input');
      entry.type='hidden';
      entry.name=key;
      entry.value=fields[key].value.trim();
      copy.append(entry);
    }
    try{copy.requestSubmit()}finally{copy.replaceChildren()}
  };
  if(offer)find('cue-brief').onclick=()=>{
    if(offer.hidden)return;
    const lines=[fields.opening.value.trim(),fields.clue.value.trim()].join('\n\n');
    copyBrief(lines,find('cue-status'),'Keep the viewpoint. Show the two different costs and what changes later.');
  };
  const prepare=connectCrew?.(form,null,()=>changed('opening'),waiting=>{
    form.inert=waiting;
    for(const key of ['look-open','example-lines','import','use','prepare']){
      const button=find(key);
      if(button)button.disabled=waiting||busy;
    }
  },(_,{fill,afterSkip,local,withOpening})=>preview(withOpening?'play':afterSkip?'skip':'film',false,fill,local,withOpening));
  const look=connectOpening?.(root,()=>!busy&&!form.inert);
  form.onsubmit=async event=>{
    event.preventDefault();
    if(root.hasAttribute('data-portable'))return;
    if(busy||!compose())return;
    const warning=[prepare?.leaving(),look?.leaving()].filter(Boolean).join(' ');
    if(warning&&!confirm('Save the scene and leave this desk? '+warning))return;
    const body=new URLSearchParams(new FormData(form));
    lock(true);
    feedback.textContent='Saving this proposal…';
    try{
      const response=await fetch(form.action,{method:'POST',body,headers:{Accept:'application/json'},redirect:'error'});
      const result=await response.json();
      if(!response.ok){
        feedback.textContent=(response.status===409&&fields.namedItem('path')?'Check the screenplay and its chapter approval in a new tab. Save a draft file to keep these lines.':
          response.status===409&&fields.namedItem('after')?'Check the earlier choice and approval in a new tab. Save a draft file to keep your edits.':
          response.status===409?'This draft was saved in another tab. Compare it before starting a new one.':
          response.status===401?'Sign in again in a new tab.':result.error||'Check your entries.')+' Your lines are still here.';
        return;
      }
      if(result.location!==new URL('./'+fields.id.value,form.action).pathname)throw new Error('Unexpected rehearsal destination.');
      dirty=false;
      saved=true;
      const mark=find('film-mark')?.dataset.filmMark;
      location.assign(result.location+(mark?'?opening='+encodeURIComponent(mark):''));
    }catch{feedback.textContent='The save was not confirmed. Your lines are still here. Check saved scenes before trying again.'}
    finally{lock(false)}
  };
  if(root.hasAttribute('data-portable')&&exampleScene){
    populate(exampleScene);
    dirty=false;
    preview('play');
  }else refresh();
}
