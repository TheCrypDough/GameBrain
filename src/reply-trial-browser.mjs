// Keep observations out of the feed and model requests until the creator
// prepares an ordinary editable Canvas question. Nothing uses localStorage.
export function suggestionTrial(root,{prepare,video,player,replay,notice}){
  const panel=root.querySelector('.lc-try');
  if(!panel)return;
  const find=selector=>panel.querySelector(selector);
  const form=find('form');
  const dialog=root.querySelector('.lc-advice');
  const review=dialog.querySelector('form');
  const start=dialog.querySelector('[data-try-here]');
  const resume=start.querySelector('[data-resume-advice]');
  const status=find('[role="status"]');
  const {prediction,observed}=form.elements;
  const edited=()=>Boolean(prediction.value||observed.value);
  let offer,current,held,previewing;
  function show(){
    dialog.close();
    find('h2').focus({preventScroll:true});
    panel.scrollIntoView({block:'start'});
  }
  function stop(){
    if(!previewing)return;
    previewing=false;
    video.pause();
  }
  function close(){
    stop();
    current=null;
    form.reset();
    panel.hidden=true;
  }
  function hold(){
    const at=video.currentTime;
    video.pause();
    held=Number.isFinite(at)?at:0;
    find('[data-held]').textContent=held.toFixed(3)+' s';
    notice(status,'');
  }
  resume.addEventListener('click',show);
  start.querySelector('[data-try-advice]').addEventListener('click',()=>{
    if(!offer||review.getAttribute('aria-busy')==='true')return;
    const index=review.elements.designChoice.selectedIndex;
    if(!offer.lines[index])return;
    if(current?.stamp===offer.stamp&&current.index===index)return show();
    if(edited()){
      resume.hidden=false;
      notice(review.querySelector('[role="status"]'),'Finish or close your notes before trying a different line.');
      resume.focus();
      return;
    }
    stop();
    current={...offer,index,line:offer.lines[index]};
    find('[data-try-author]').textContent=current.author;
    find('[data-try-line]').textContent=current.line;
    const lines='?lines='+encodeURIComponent(JSON.stringify({trial:[current.id,index,current.stamp]}));
    find('[data-try-film]').href=root.dataset.project+'/story-lab/short'+lines;
    find('[data-try-choice]').href=root.dataset.project+'/story-lab/moment'+lines;
    find('[data-try-level]').href=root.dataset.project+'/levels'+lines;
    find('[data-try-stage]').href=root.dataset.project+'/film-stage'+lines;
    notice(status,'');
    panel.hidden=false;
    if(video)hold();
    show();
  });
  if(video){
    find('[data-hold]').addEventListener('click',hold);
    video.addEventListener('pause',()=>{if(video.paused)previewing=false;});
    video.addEventListener('error',()=>{previewing=false;});
    for(const button of panel.querySelectorAll('[data-rehearse]'))button.addEventListener('click',()=>{
      notice(status,'');
      previewing=true;
      replay(Math.max(0,held-1),button.dataset.rehearse,status,held+1);
      video.scrollIntoView({block:'nearest'});
    });
  }
  if(player)find('[data-try-game]').addEventListener('click',()=>{
    player.focus({preventScroll:true});
    player.scrollIntoView({block:'nearest'});
  });
  find('[data-end-trial]').addEventListener('click',()=>{
    if(edited()&&!window.confirm('Discard these private observations?'))return;
    const trigger=root.querySelector('[data-trial-key="'+current.stamp+'"]');
    close();
    (trigger??root.querySelector('#lc-text')).focus();
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(!current)return;
    const {id,index,stamp,author,line,role}=current;
    if(!observed.value.trim()){
      notice(status,'Describe what you noticed, even if the result was unclear.');
      observed.focus();
      return;
    }
    const question=[prediction.value.trim()?'I expected '+prediction.value.trim():'',
      'I noticed '+observed.value.trim(),
      'What should I change next? Suggest one comparison I can repeat.'].filter(Boolean).join('\n');
    const issue=prepare({keys:{trial:[id,index,stamp]},quotes:[{author,line}],trial:true},role,question,close);
    if(issue)notice(status,issue);
  });
  return (button,author)=>{
    const stamp=button.dataset.trialKey;
    const reply=button.closest('li').querySelector('[data-reply]');
    offer=stamp&&reply?{id:reply.dataset.reply,role:reply.dataset.role,stamp,author,
      lines:JSON.parse(button.dataset.passages)}:null;
    start.hidden=!offer;
    resume.hidden=!current;
  };
}
