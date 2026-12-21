// Keep the clock on the device that is actually playing the mix. The host
// supplies the audition and uses the very same PCM digest for the recording.
export function listening({box,path,show,stop,end,ready,lens,status,refresh}) {
  const by=k=>box.querySelector('[data-'+k+']');
  const form=box.querySelector('form');
  const fields=form.elements;
  const {room,feet,score,audio,confirm}=fields;
  const controls=[room,feet,score];
  let ctx,source,version=0,link,request,since;
  const notice=text=>{by('listening').textContent=text;};
  function halt(){
    version++;
    cancelAnimationFrame(request);
    const pending=!by('stop').disabled;
    if(pending&&!source)notice('Preparation stopped. Choose Listen with picture to try again.');
    if(source){
      source.onended=null;
      try{source.stop();}catch{}
      source.disconnect();source=null;
      refresh();
      notice('Stopped. Play the complete mix against the picture to check timing.');
    }
    by('stop').disabled=true;
    by('audition').disabled=false;
  }
  function clear(){
    if(link)URL.revokeObjectURL(link);
    link=null;
    by('wav').hidden=true;
    by('wav').removeAttribute('href');
    audio.value='';
    if(confirm){
      confirm.checked=false;
      confirm.disabled=true;
      by('create').disabled=true;
    }
  }
  function reset(){
    halt();
    clear();
    by('feet').value=feet.value;
    by('score').value=score.value;
    notice('Play the new mix to check the timing and levels.');
  }
  for(const item of controls){
    item.addEventListener('input',reset);
    item.addEventListener('change',reset);
  }
  if(confirm)confirm.onchange=()=>{by('create').disabled=!confirm.checked||!audio.value;};
  form.addEventListener('submit',event=>{
    if(!confirm?.checked||!audio.value){
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    halt();
  },true);
  window.addEventListener('pagehide',()=>{halt();clear();});
  window.addEventListener('pageshow',event=>{if(event.persisted)reset();});
  by('stop').onclick=halt;
  by('audition').onclick=async()=>{
    stop();clear();
    if(!ready())return notice('Use a device with WebGL 2 to review the picture and sound together.');
    const run=++version;
    by('audition').disabled=true;
    by('stop').disabled=false;
    notice('Preparing this mix…');
    try{
      ctx??=new AudioContext();
      await ctx.resume();
      if(run!==version)return;
      const body=new URLSearchParams();
      for(const name of ['review','digest','feet','score','room'])body.set(name,fields[name].value);
      const result=await fetch(path+'/listen',{method:'POST',body,cache:'no-store',redirect:'error'});
      const digest=result.headers.get('X-Audition');
      const audible=result.headers.get('X-Audible')==='yes';
      if(!result.ok||!digest||!result.headers.get('content-type')?.startsWith('audio/wav'))throw Error();
      const bytes=await result.arrayBuffer();
      const buffer=await ctx.decodeAudioData(bytes.slice(0));
      if(run!==version)return;
      if(!ready()||ctx.state!=='running')throw Error();
      source=ctx.createBufferSource();
      source.buffer=buffer;
      source.connect(ctx.destination);
      source.onended=()=>{
        if(run!==version)return;
        halt();
        show(end);
        if(!ready())return;
        audio.value=digest;
        link=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
        by('wav').href=link;by('wav').hidden=false;
        if(confirm)confirm.disabled=false;
        status('Mix finished. Return to Sound check to adjust the levels or keep the mix.');
        notice(audible?'Finished. Can you hear the steps without losing the music? Check the mix or try other levels.':
          'Silent mix. Choose music or a pass with footsteps if you meant to hear sound.');
      };
      notice('Playing with the camera. Pause with the picture controls or Stop.');
      status(audible?'Listening with picture…':'Checking a silent mix…');
      lens.scrollIntoView({block:'center'});
      let previous=-1;
      function tick(){
        if(run!==version)return;
        const frame=Math.min(end,Math.max(0,Math.floor((ctx.currentTime-since)*24)));
        if(frame!==previous)show(frame);
        previous=frame;
        if(run===version)request=requestAnimationFrame(tick);
      }
      since=ctx.currentTime+.04;
      source.start(since);
      tick();
    }catch{
      if(run!==version)return;
      halt();clear();
      notice('Check audio access and the latest picture decision. Reopen this pass before trying again.');
    }
  };
  return {halt,active:()=>!!source};
}
