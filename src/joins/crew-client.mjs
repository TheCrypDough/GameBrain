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
  for(const button of room.querySelectorAll('[data-jt-try]')){
    const {pick}=post.replies[Number(button.dataset.jtTry)];
    const author=post.replies.filter(row=>row.pick?.key===pick.key).map(r=>r.author).join(', ');
    button.onclick=()=>preview(item,pick,author);
  }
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
      const check=point('Check for replies','?rehearsal='+item.id+'&discussion=mission.'+data.id+'#editorial-team');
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
