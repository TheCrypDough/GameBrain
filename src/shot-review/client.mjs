const root=document.querySelector('[data-shot-review]');
const pick=selector=>root.querySelector(selector);
const analysis=pick('[data-analyze]');
if(analysis){
  const mode=analysis.elements.mode;
  const update=()=>{
    pick('[data-marks]').hidden=mode.value!=='manual';
    pick('[data-mode-tip]').textContent={
      manual:'Enter increasing source frame numbers, separated by commas. An empty list keeps one shot. This starts a fresh pass with its own notes.',
      plan:'Use the exact frame numbers from the story or launch clip. The picture still supplies colors and movement estimates.',
      measure:'Find strong picture changes and dips to black. Review the suggested boundaries. Correct them on another pass.'
    }[mode.value];
  };
  mode.onchange=update;
  update();
  analysis.addEventListener('submit',()=>{
    pick('[data-run-scan]').disabled=true;
    analysis.querySelector('[role=status]').textContent=' Reading the primary video on this host…';
  });
  window.addEventListener('pageshow',()=>{
    update();
    pick('[data-run-scan]').disabled=false;
    analysis.querySelector('[role=status]').textContent='';
  });
}

const desk=pick('[data-study]');
if(desk)review(JSON.parse(desk.dataset.study));

function review({rows,fps,videoStart=0,words,mic,bed}){
  const video=pick('[data-source]'),notes=pick('[data-note-form]'),trim=pick('[data-trim]');
  const buttons=[...root.querySelectorAll('[data-pick]')],drafts=new Map();
  let row,limit,playing=false,stopAtEnd=0;
  let pictures;
  if(video)pictures=stills(video,fps,videoStart);

  function stop(){
    if(!video)return;
    playing=false;
    cancelAnimationFrame(stopAtEnd);
    video.pause();
    pick('[data-play]').textContent='Play shot';
  }
  function frame(){
    return Math.max(0,Math.floor((video.currentTime-videoStart)*fps+.00001));
  }
  function seek(k){
    if(!video)return;
    stop();
    video.currentTime=videoStart+(k+.4)/fps;
    pick('[data-position]').textContent='Frame '+k;
  }
  function play(){
    if(playing)return stop();
    seek(row.from);
    const label=pick('[data-play]');
    playing=true;
    label.textContent='Pause';
    function check(){
      if(!playing)return;
      pick('[data-position]').textContent='Frame '+frame();
      if(frame()>=row.to||video.ended)return seek(row.to-1);
      stopAtEnd=requestAnimationFrame(check);
    }
    video.play().then(check).catch(e=>{
      if(e.name!=='AbortError'){
        pick('[data-position]').textContent='Check playback in the Library.';
        stop();
      }
    });
  }
  if(video){
    const controls=pick('[data-controls]');
    video.controls=false;
    controls.onclick=()=>{
      stop();
      video.controls=!video.controls;
      controls.setAttribute('aria-pressed',String(video.controls));
      controls.textContent=video.controls?'Hide full recording controls':'Show full recording controls';
    };
    pick('[data-play]').onclick=play;
    for(const button of root.querySelectorAll('[data-step]'))button.onclick=()=>
      seek(Math.max(row.from,Math.min(row.to-1,frame()+Number(button.dataset.step))));
    video.onpause=()=>{if(video.paused)stop()};
    video.ontimeupdate=()=>{pick('[data-position]').textContent='Frame '+frame()};
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  }
  function showNotes(){
    const area=pick('[data-note-list]');
    area.replaceChildren();
    for(const [i,entry] of row.notes.entries()){
      const line=document.createElement('p');
      line.textContent=entry.camera+' · '+entry.transition+' · '+entry.note;
      if(i===0)line.dataset.savedNote='';
      else line.prepend('Earlier · ');
      area.append(line);
    }
    if(row.notes.length)pick('[data-direct]').open=true;
    if(!notes)return;
    const f=notes.elements,n=row.notes[0],draft=drafts.get(row.from)??n;
    f.prior.value=n?.id||'';
    f.frame.value=row.from;
    for(const key of ['camera','transition','note'])f[key].value=draft?.[key]||'';
  }
  if(notes){
    notes.oninput=()=>{
      const f=notes.elements;
      drafts.set(row.from,{camera:f.camera.value,transition:f.transition.value,note:f.note.value});
    };
    notes.onsubmit=()=>{
      drafts.delete(row.from);
      if(drafts.size&&!window.confirm('Other shots have unsaved directions. Save just this shot and leave those drafts?')){
        notes.oninput();
        return false;
      }
      drafts.clear();
    };
    window.addEventListener('beforeunload',event=>{
      if(!drafts.size)return;
      event.preventDefault();
      event.returnValue='';
    });
  }
  function change(){
    const {count,review,side}=trim.elements;
    review.checked=false;
    limit=row[side.value];
    count.max=String(limit);
    const n=count.valueAsNumber;
    const valid=Number.isSafeInteger(n)&&n>0&&n<=limit;
    pick('[data-save-trim]').disabled=!valid;
    const note=pick('[data-trim-note]');
    if(!valid){
      note.textContent='Choose 1 to '+limit+' frames. Keep a frame of the primary picture on each side.';
      pictures.stop();
      pick('[data-frames]').disabled=true;
      return;
    }
    const from=side.value==='tail'?row.from-n:row.from,to=from+n;
    const affected=words.filter(([a,b])=>a<to&&b>from).length;
    note.textContent='Remove source frames '+from+'–'+(to-1)+' ('+Math.round(n/fps*1000)+' ms). '+
      (affected?affected+' timed phrase'+(affected===1?'':'s')+(affected===1?' overlaps. ':' overlap. '):words.length?'No timed phrase overlaps. ':'No timed words to check. ')+
      (mic?'Microphone':'Primary sound')+(bed?' and music':'')+' will shorten with the picture.';
    pictures.show(row.from,from,to);
  }
  if(trim){
    trim.elements.side.onchange=()=>{
      const f=trim.elements;
      if(f.count.valueAsNumber>row[f.side.value])f.count.value=row[f.side.value];
      change();
    };
    trim.elements.count.oninput=change;
  }

  function select(next){
    row=next;
    seek(row.from);
    const i=rows.indexOf(row);
    for(const [n,b] of buttons.entries())b.setAttribute('aria-pressed',String(n===i));
    pick('[data-title]').textContent='Shot '+(i+1)+' · '+row.clock+' · '+(row.to-row.from)+' frames';
    pick('[data-motion]').textContent=row.motion;
    pick('[data-meter]').textContent=[row.basis,row.join,'Brightness '+row.luma+'/255','Saturation '+row.saturation+'%'].join(' · ');
    const swatch=buttons[i].querySelector('svg').cloneNode(true);
    pick('[data-color]').replaceChildren(swatch,document.createTextNode(row.palette.join('  ')));
    showNotes();
    const listen=pick('[data-listen]');
    const previous=rows[i-1];
    const delta=previous?row.luma-previous.luma:0;
    listen.textContent=!i?'':Math.abs(delta)>=48?
      'The next shot is '+Math.abs(delta)+' levels '+(delta>0?'brighter':'darker')+'. Watch where your eye goes first. Is that the detail you want to reveal?':
      row.join==='Dip to dark'?'Listen through the dark frames. Does the next sound arrive before or after the picture?':
      'Try one pass with your eyes closed. Does the sound carry the action across the cut?';
    const explanation=pick('[data-join-message]');
    if(!trim){explanation.textContent='Re-pin the original sources to compare the join.';return}
    trim.hidden=!row.tail&&!row.head;
    if(trim.hidden){
      explanation.textContent=i?
        'This join is too short or already contains another cut or picture. Choose a continuous primary join.':
        'Choose the second shot or a later shot to check what carries across from the previous one.';
      pictures.stop();
      return;
    }
    explanation.textContent='A shows the primary recording at the cut. B shortens one side. Only the new copy will change.';
    const f=trim.elements;
    f.frame.value=row.from;
    f.side.value=row.tail?'tail':'head';
    for(const option of f.side.options)option.disabled=!row[option.value];
    f.count.value=Math.min(3,row[f.side.value]);
    change();
  }
  for(const [i,button] of buttons.entries())button.onclick=()=>{
    select(rows[i]);
    history.replaceState(null,'','#frame-'+row.from);
    if(matchMedia('(max-width:850px)').matches)pick('.sj-primary').scrollIntoView({block:'start'});
  };
  const start=rows.find(r=>'#frame-'+r.from===location.hash)||rows[1]||rows[0];
  select(start);
  if(location.hash==='#frame-'+start.from)pick('.sj-primary').scrollIntoView({block:'start'});
}

// Use one muted decoder for all stills and a separate element for playback.
// The old request loses ownership before a new seek, including delayed data.
function stills(source,fps,videoStart){
  const decoder=document.createElement('video');
  decoder.muted=true;
  decoder.playsInline=true;
  decoder.preload='auto';
  decoder.src=source.src;
  const pictures=pick('[data-pictures]'),note=pick('[data-image-note]');
  const verify=pick('[data-frames]');
  verify.onclick=checkFrames;
  let controller;
  function stop(){
    controller?.abort();
    verify.disabled=false;
    delete pictures.dataset.checked;
    delete pictures.dataset.ready;
    delete pictures.dataset.cut;
    note.textContent='';
    for(const target of pictures.querySelectorAll('canvas'))target.getContext('2d').clearRect(0,0,target.width,target.height);
    for(const label of pictures.querySelectorAll('b'))label.textContent='—';
  }
  function waitFor(event,signal,ready){
    if(ready())return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const clean=()=>{
        clearTimeout(timer);
        decoder.removeEventListener(event,ok);
        decoder.removeEventListener('error',fail);
        signal.removeEventListener('abort',fail);
      };
      const fail=()=>{clean();reject(new Error('Could not show frame'))};
      const ok=()=>{if(ready()){clean();resolve()}};
      const timer=setTimeout(fail,7000);
      decoder.addEventListener(event,ok);
      decoder.addEventListener('error',fail);
      signal.addEventListener('abort',fail);
    });
  }
  async function image(index,targets,signal){
    const t=videoStart+(index+.44)/fps;
    decoder.currentTime=t;
    await waitFor('seeked',signal,()=>!decoder.seeking&&decoder.readyState>=2&&Math.abs(decoder.currentTime-t)<.05);
    signal.throwIfAborted();
    for(const key of targets){
      const canvas=pick('[data-still="'+key+'"]');
      const w=canvas.width,h=canvas.height,c=canvas.getContext('2d');
      const scale=Math.min(w/decoder.videoWidth,h/decoder.videoHeight);
      const width=scale*decoder.videoWidth,height=scale*decoder.videoHeight;
      c.clearRect(0,0,w,h);
      c.drawImage(decoder,(w-width)/2,(h-height)/2,width,height);
      pick('[data-frame="'+key+'"]').textContent=index;
    }
  }
  async function show(boundary,from,to){
    stop();
    controller=new AbortController();
    const {signal}=controller;
    note.textContent='Loading the frames…';
    try{
      // During rapid changes a previous seek can leave readyState at metadata.
      // loadeddata only fires once. A subsequent seek needs just the track metadata.
      await waitFor('loadedmetadata',signal,()=>decoder.readyState>=1);
      signal.throwIfAborted();
      const pairs=new Map();
      for(const [k,n] of [['left',boundary-1],['right',boundary],['trim-left',from-1],['trim-right',to]]){
        if(!pairs.has(n))pairs.set(n,[]);
        pairs.get(n).push(k);
      }
      for(const [n,list] of pairs)await image(n,list,signal);
      signal.throwIfAborted();
      pictures.dataset.ready=boundary;
      pictures.dataset.cut=from+'-'+to;
      note.textContent='Browser previews use source time. Check both renders for final picture and sound.';
    }catch{
      if(!signal.aborted)note.textContent='Preview unavailable. Check the original in the Library before deciding.';
    }
  }
  async function checkFrames(){
    const form=pick('[data-trim]');
    if(!form.elements.count.checkValidity())return;
    const body=new URLSearchParams();
    for(const key of ['frame','side','count','stamp'])body.set(key,form.elements[key].value);
    const boundary=Number(body.get('frame')),n=Number(body.get('count'));
    const from=body.get('side')==='tail'?boundary-n:boundary,to=from+n;
    stop();
    controller=new AbortController();
    const {signal}=controller;
    verify.disabled=true;
    note.textContent='Checking the four frames on the render clock…';
    try{
      const res=await fetch(verify.dataset.frames,{method:'POST',signal,body,redirect:'error'});
      if(!res.ok||res.headers.get('Content-Type')!=='application/octet-stream')throw new Error('Frame check stopped.');
      const data=new Uint8ClampedArray(await res.arrayBuffer());
      const size=352*198*4;
      if(data.length!==size*4)throw new Error('Missing picture.');
      signal.throwIfAborted();
      for(const [i,key] of ['left','right','trim-left','trim-right'].entries()){
        const canvas=pick('[data-still="'+key+'"]');
        const img=new ImageData(data.subarray(i*size,(i+1)*size),352,198);
        canvas.getContext('2d').putImageData(img,0,0);
        pick('[data-frame="'+key+'"]').textContent=[boundary-1,boundary,from-1,to][i];
      }
      pictures.dataset.ready=boundary;
      pictures.dataset.cut=from+'-'+to;
      pictures.dataset.checked='true';
      note.textContent='Checked on the render clock · Primary picture only. Compare both prints for the final sound and framing.';
    }catch{
      if(!signal.aborted)note.textContent='Could not check the frames. Check the pins and local FFmpeg or try again after the active edit finishes.';
    }finally{
      if(!signal.aborted)verify.disabled=false;
    }
  }
  return {stop,show};
}
