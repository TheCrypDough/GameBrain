// Only the selected time, original file digest and review clock leave the player.
// The user inspects the host's decoded PNG before deciding to pin it.
export function coverStill(q,info,player,canOpen){
  const open=q('still'),dialog=q('still-dialog'),picture=q('still-image'),title=q('still-title');
  const save=q('keep-still'),close=q('close-still'),compare=q('compare-stills'),review=q('still-review');
  const target=compare.href,art=review.href,choices=[];
  const say=text=>{q('still-info').textContent=text;};
  const alert=text=>{q('still-error').textContent=text;};
  let active,source,pinning=false;
  function leave(event){
    if(pinning){event.preventDefault();event.returnValue='';}
  }
  window.addEventListener('beforeunload',leave);
  close.onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(pinning)e.preventDefault();};
  dialog.onclose=()=>{
    active?.controller.abort();active=null;
    picture.removeAttribute('src');
    if(source)URL.revokeObjectURL(source);
    source=null;
    open.focus({preventScroll:true});
  };
  async function request(session,mode){
    const {controller,clock,frame,proof}=session;
    const data=JSON.stringify({mode,digest:info.digest,clock,frame,proof});
    const r=await fetch(info.path+'/still',{method:'POST',redirect:'error',body:new URLSearchParams({data}),
      headers:{accept:'application/json'},signal:controller.signal});
    if(!r.ok){
      const reply=await r.json().catch(()=>null);
      throw Error(reply?.error||'Check your Studio session and try again.');
    }
    return r;
  }
  open.onclick=async()=>{
    if(!canOpen()||active)return;
    const session=active={controller:new AbortController(),clock:player.clock,frame:player.frame};
    title.textContent='Frame '+session.frame+' · Cover still';
    save.hidden=picture.hidden=review.hidden=compare.hidden=true;
    alert('');say('Finding this picture in the video…');
    dialog.showModal();
    try{
      const r=await request(session,'preview');
      const proof=r.headers.get('x-still-proof');
      if(!proof||r.headers.get('content-type')!=='image/png')throw Error('Reopen the video to try again.');
      const blob=await r.blob();
      if(active!==session)return;
      picture.src=source=URL.createObjectURL(blob);
      await picture.decode();
      if(active!==session)return;
      session.proof=proof;
      picture.hidden=save.hidden=false;
      say(picture.naturalWidth+' × '+picture.naturalHeight+' PNG · Check the moment. Save a clean image with the video’s credit and rights in this project.');
    }catch(e){
      if(active===session){say('');alert(e.message);}
    }
  };
  save.onclick=async()=>{
    if(!active?.proof||pinning||save.hidden)return;
    pinning=close.disabled=save.disabled=true;
    alert('');say('Checking the frame and pinning it to this project…');
    try{
      const reply=await request(active,'pin');
      const {versionId}=await reply.json();
      if(!versionId)throw Error('Check the Library before trying again.');
      if(!choices.includes(versionId))choices.push(versionId);
      if(choices.length>4)choices.shift();
      compare.href=target+'#art-'+choices.join(',');
      review.href=art+'/'+versionId;
      save.hidden=true;
      compare.hidden=review.hidden=false;
      say(choices.length===1?'Saved to the Library. Return to pick a second frame or compare with other pinned art.':
        'Saved to the Library. Compare the last '+choices.length+' stills you picked here.');
      compare.focus();
    }catch(e){
      say('Check your Library if the connection dropped. Saving the same frame again reuses its pin.');
      alert(e.message);
    }finally{
      pinning=close.disabled=save.disabled=false;
      if(!save.hidden)save.focus();
    }
  };
}
