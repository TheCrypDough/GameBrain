import {trimmed} from './timing.mjs';

function point(text,path){
  const link=document.createElement('a');
  link.href=path;link.textContent=text;
  return link;
}

export function askEditors({room,find,model,preview}){
  const {review,draft,access}=model,form=find('ask-form');
  if(!review)return;
  const {item,post}=review;
  compareTeam(find('ab'),i=>room.querySelector('[data-jt-try="'+i+'"]')?.click());
  for(const button of room.querySelectorAll('[data-jt-try]')){
    const {pick}=post.replies[Number(button.dataset.jtTry)];
    const author=post.replies.filter(row=>row.pick?.key===pick.key).map(r=>r.author).join(', ');
    button.onclick=()=>preview(item,pick,author);
  }
  sendQuestions(form,find,draft,access,id=>'?rehearsal='+item.id+'&discussion=mission.'+id+'#editorial-team');
}

export function sendQuestions(form,find,draft,access,back){
  if(!form)return;
  const seats=[...form.querySelectorAll('[data-jt-seat]')],send=find('send'),share=find('share'),status=find('sent');
  const load=()=>share?.checked?draft.direction:draft.question;
  function update(){
    send.disabled=!seats.some(s=>s.checked);
    find('brief').textContent=load();
  }
  form.onchange=update;
  update();
  form.onsubmit=async event=>{
    event.preventDefault();
    if(send.disabled)return;
    const fields=new URLSearchParams(new FormData(form));
    fields.set('brief',load());
    status.textContent='Preparing the mission…';
    const buttons=[send,...seats,...(share?[share]:[])];
    for(const el of buttons)el.disabled=true;
    try{
      const response=await fetch(form.action,{method:'POST',redirect:'error',headers:{Accept:'application/json'},body:fields});
      const data=await response.json();
      if(!response.ok||!data.id)throw new Error(data.error||'Check the project scope and selected roles.');
      const project=form.getAttribute('action').split('/canvas')[0];
      const mission=point(access.auto?'Open mission ↗':'Review and approve ↗',project+'/missions/'+data.id);
      mission.target='_blank';mission.rel='noopener';
      const check=point('Check for replies',back(data.id));
      status.replaceChildren(document.createTextNode(access.auto?'Mission started. ':'Mission drafted. '),mission,check);
    }catch(error){
      status.textContent=error instanceof TypeError||error instanceof SyntaxError?
        'Check the Studio connection and look for the mission in Canvas before retrying.':error.message;
      for(const el of buttons)el.disabled=false;
      update();
    }
  };
}

export function compareTiming({clips,rate,edits,item,pick}){
  const {index:i,trims:saved,lock}=item;
  // One end of each clip is shared with a neighboring cut. A new trim
  // there can change what the team was asked to protect.
  if(edits[i-1]?.[1]!==saved[i-1]?.[1]||edits[i+1]?.[0]!==saved[i+1]?.[0]||
    lock.some((keep,j)=>keep&&edits[i][j]!==saved[i][j]))return;
  const choice=[pick.end,pick.start];
  const trial=trimmed(clips,edits.with(i,choice),rate);
  if(!trial)return;
  return {choice,trial,baseline:trimmed(clips,edits.with(i,saved[i]),rate)};
}

function compareTeam(panel,tryTiming){
  if(!panel)return;
  const select=panel.querySelector('select');
  const briefs=panel.querySelectorAll('[data-jt-briefing]');
  const get=k=>panel.querySelector('[data-jt-'+k+']');
  const form=select.form;
  const clear=compareMovies(panel,form);
  function update(){
    for(const [i,node] of briefs.entries())node.hidden=i!==select.selectedIndex;
    clear?.();
  }
  select.onchange=update;
  get('use').onclick=()=>{
    get('take')?.pause();
    tryTiming(select.selectedOptions[0].dataset.reply);
  };
}

export function compareMovies(panel,form,{query='crew',labels=['Saved rehearsal','Team proposal'],ready,reset}={}){
  const get=k=>panel.querySelector('[data-jt-'+k+']');
  if(!get('compare'))return;
  let job,urls=[];
  const video=get('take'),status=get('ab-state');
  function clear(){
    job?.abort();
    job=null;
    reset?.();
    get('pair').hidden=true;
    video.pause();
    video.removeAttribute('src');
    video.load();
    for(const src of urls)URL.revokeObjectURL(src);
    urls=[];
    status.textContent='';
    get('compare').disabled=false;
    get('cancel').hidden=true;
  }
  async function play(index){
    if(!urls.length)return;
    const url=urls[index];
    video.pause();
    if(video.src!==url)video.src=url;
    else video.currentTime=0;
    status.textContent=(index?'B · ':'A · ')+labels[index];
    try{await video.play();}catch{
      if(video.src===url&&urls.includes(url))status.textContent='Press Play or check this file in the editable ZIP.';
    }
  }
  function show(first){
    video.src=first;
    get('pair').hidden=false;
    status.textContent='A · '+labels[0]+' ready. Play both versions to judge the timing.';
    ready?.();
    get('a').focus({preventScroll:true});
    video.scrollIntoView({block:'nearest'});
  }
  get('compare').onclick=async()=>{
    if(job)return;
    clear();
    const request=job=new AbortController();
    get('compare').disabled=true;
    get('cancel').hidden=false;
    const fields=new URLSearchParams(new FormData(form));
    try{
      for(const key of ['a','b']){
        status.textContent='Rendering '+labels[key==='a'?0:1].toLowerCase()+'…';
        const url=new URL(form.action);
        url.searchParams.set(query,key);
        const response=await fetch(url,{method:'POST',body:fields,headers:{Accept:'application/json'},
          signal:request.signal,redirect:'error'});
        if(!response.ok)throw Error((await response.json()).error||'Check the saved timing.');
        if(response.headers.get('content-type')!=='video/mp4')throw Error('No movie returned.');
        const bytes=await response.blob();
        if(job!==request)return;
        urls.push(URL.createObjectURL(bytes));
      }
      show(urls[0]);
    }catch(error){
      if(job===request){
        clear();
        status.textContent=error.message;
      }
    }finally{
      if(job===request){
        job=null;
        get('compare').disabled=false;
        get('cancel').hidden=true;
      }
    }
  };
  get('a').onclick=()=>play(0);
  get('b').onclick=()=>play(1);
  get('cancel').onclick=()=>{clear();get('compare').focus();status.textContent='Comparison canceled.';};
  document.addEventListener('play',event=>{if(event.target!==video)video.pause();},true);
  if(panel.tagName==='DETAILS')panel.ontoggle=()=>{if(!panel.open)video.pause();};
  window.addEventListener('pagehide',clear);
  return clear;
}
