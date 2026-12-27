// These buttons open existing private rehearsals. Only the creator can
// describe a result. A test never sends a message or changes the movie.
export function cutChecks(root,{frames,hold,play,busy,rehearsal}){
  const [saved,trial]=frames;
  const note=root.querySelector('[data-keep-cut-note]');
  const form=note.querySelector('form'),text=form.elements.brief;
  const guide=root.querySelector('[data-check-guide]');
  const back=root.querySelector('[data-return-check]');
  const afterSkip=root.querySelector('[data-cut-path=skip]');
  const timer=root.querySelector('[data-run-clock]');
  const controls=root.querySelector('[data-try-choice]');
  const label=root.querySelector('[data-timing-label]');
  const messages={
    timing:'Watch the two stops at F'+saved+' and F'+trial+'. Which gives you enough time to see the clue?',
    listen:'Listen through F'+saved+'. At the switch to the choice, did you hear anything you would change?',
    wait:'Try waiting and then making a choice yourself. Did the timer give you enough time?',
    skip:'Read the reminder without the opening. Can you say what each choice risks?'
  };
  function focus(target,top){
    target.focus({preventScroll:true});
    top.scrollIntoView({block:'start'});
  }
  function record(){
    if(busy())return;
    rehearsal.stop();
    hold(0);
    note.open=true;
    focus(text,note);
  }
  let active;
  for(const button of root.querySelectorAll('[data-crew-test]')){
    const key=button.dataset.crewTest;
    const media=key==='timing'||key==='listen';
    if(!Object.hasOwn(messages,key))continue;
    button.hidden=false;
    button.onclick=()=>{
      if(document.hidden||busy())return;
      active=button;
      hold(0);
      rehearsal.reset(key==='skip');
      back.hidden=key!=='timing';
      guide.hidden=false;
      const author=button.closest('[data-scene-note]').querySelector('summary').textContent;
      guide.querySelector('[data-check-name]').textContent=author+' · F'+saved;
      guide.querySelector('[data-check-prompt]').textContent=messages[key];
      if(media){
        const control=root.querySelector(key==='timing'?'[data-both]':'[data-see-opening]');
        if(control.hidden){
          guide.querySelector('[data-check-prompt]').textContent='Wait for the opening to load or check the original movie.';
          return focus(guide.querySelector('[data-back-reply]'),guide);
        }
        play(0,key==='timing',key==='listen');
        focus(control,label);
      }else{
        if(key==='wait')timer.click();
        focus(key==='wait'?timer:afterSkip,controls);
      }
    };
  }
  guide.querySelector('[data-record-check]').onclick=back.onclick=record;
  guide.querySelector('[data-back-reply]').onclick=()=>{
    rehearsal.stop();
    hold(0);
    guide.hidden=back.hidden=true;
    const detail=active.closest('details');
    detail.open=true;
    focus(active,detail);
  };
  text.addEventListener('focus',()=>rehearsal.stop());
  const output=form.querySelector('[role=status]'),submit=form.querySelector('button');
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(submit.disabled||busy()||note.hidden)return;
    if(!text.value.trim()){output.textContent='Write down what you noticed first.';return}
    const body=new URLSearchParams(new FormData(form));
    submit.disabled=text.readOnly=true;
    output.textContent='Saving…';
    try{
      const response=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},body});
      const data=await response.json();
      if(!response.ok){output.textContent=data.error||'Check the source approval before saving.';return}
      if(data.id!==body.get('id')||!data.nextId)throw Error('Missing receipt');
      const url=new URL(location.href);
      url.searchParams.set('discussion','brief.'+data.id);
      url.hash='cut-notes';
      const link=document.createElement('a');
      link.href=url.href;
      link.textContent='Read saved note at F'+saved;
      form.elements.namedItem('id').value=data.nextId;
      text.value='';
      output.replaceChildren('Saved on Canvas. ',link);
    }catch{
      output.textContent='Could not confirm the note. Retry without changing the text or check Canvas.';
    }finally{submit.disabled=text.readOnly=false}
  });
}
