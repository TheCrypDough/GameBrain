import {pictureFrame} from './follow-window.mjs';
import {paintPrint} from './surface-ink.mjs';
import {surfaceMovie} from './surface-movie.mjs';
import {printSave} from './surface-save.mjs';
import {newArtwork} from './artwork.mjs';
import {foregroundEditor} from './foreground-editor.mjs';

function download(blob,name){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}

function drawGrid(pen,points){
  pen.lineWidth=Math.max(1,pen.canvas.width/680);
  for(let i=0;i<25;i++){
    const [x,y]=points[i];
    pen.strokeStyle='rgba(19,38,34,.95)';
    pen.beginPath();
    if(i%5!==4){pen.moveTo(x,y);pen.lineTo(...points[i+1]);}
    if(i<20){pen.moveTo(x,y);pen.lineTo(...points[i+5]);}
    pen.stroke();pen.strokeStyle='#7bf3dc';pen.lineWidth*=.6;pen.stroke();pen.lineWidth/=.6;
    pen.fillStyle='#fff8c8';pen.fillRect(x-2,y-2,4,4);
  }
}

export function surfaceEditor(parent,back){
  const root=parent.querySelector('[data-surface]');
  const get=key=>root.querySelector('[data-su-'+key+']');
  const ink=newArtwork();
  const edit=printSave(get,()=>!current||!clip||!texture||get('movie').disabled?null:{
    track:current,clip,art:art.value,texture,settings:settings(),foreground:front.keys(),...movie.draft()
  });
  const movie=surfaceMovie(get,edit);
  const front=foregroundEditor(get,{paint,seek,quiet,clear:edit.clear});
  root.addEventListener('input',event=>{if(event.target!==get('frame'))edit.clear();});
  let clip;
  const video=get('video'),canvas=get('picture'),status=get('status'),time=get('time');
  const brush=canvas.getContext('2d',{willReadFrequently:true}),strip=get('strip').getContext('2d');
  const art=get('preset'),file=get('file'),grid=get('grid'),original=get('original');
  const keys=['scale','across','down','opacity','shade'];
  const settings=()=>Object.fromEntries(keys.map(key=>[key,+get(key).value]));
  let current,url,ticket=0,texture,tick,loop,index=0;
  function paint(showGrid=grid.checked,annotate=true){
    if(!current||video.readyState<2||video.seeking)return;
    const {frames,fps,mesh,first}=current;
    const {width,height}=mesh;
    const row=mesh.frames[index],points=row.vertices;
    brush.drawImage(video,0,0,width,height);
    const cover=front.cover(index);
    if(!original.checked)paintPrint(brush,points,texture,settings(),null,cover);
    if(showGrid&&points)drawGrid(brush,points);
    time.value=String(index);
    const name=first+index;
    const state=row.status==='lost'?'Hidden · '+(row.reason==='texture'?'low texture':
      row.reason.includes('fold')?'folded patch':'lost track'):
      row.status==='reference'?'Reference':Math.round(row.support*100)+'% support';
    get('clock').textContent='f'+name+' · '+(name/fps).toFixed(2)+' s · '+state;
    time.setAttribute('aria-valuetext','Frame '+name+' · '+state);
    canvas.setAttribute('aria-label','Frame '+name+' · '+(original.checked?'Original picture':state));
    const bar=strip.canvas.width/frames;
    for(let i=0;i<frames;i++){
      const f=mesh.frames[i];
      strip.fillStyle=f.status==='lost'?'#ae5949':f.status==='reference'?'#ffd277':'#358773';
      strip.fillRect(i*bar,0,bar+1,14);
    }
    if(annotate)front.annotate(brush,strip,bar);
    strip.fillStyle='#fff';strip.fillRect(index*bar,0,Math.max(3,bar),14);
    get('still').disabled=false;
  }
  function stop(){
    if(tick!==undefined)video.cancelVideoFrameCallback(tick);
    cancelAnimationFrame(loop);
    tick=loop=undefined;
    get('play').textContent='Play';
  }
  function quiet(){video.pause();stop();}
  function sync(seconds){
    if(!current||video.seeking)return;
    index=Math.min(current.frames-1,Math.max(0,pictureFrame(seconds,current.fps)));
    paint();
  }
  function advance(){
    if(!current||video.paused)return;
    if(video.requestVideoFrameCallback)
      tick=video.requestVideoFrameCallback((_,meta)=>{sync(meta.mediaTime);advance();});
    else loop=requestAnimationFrame(()=>{sync(video.currentTime);advance();});
  }
  function seek(i){
    quiet();
    if(!current)return;
    index=i;
    time.value=String(i);
    get('still').disabled=true;
    video.currentTime=(index+.2)/current.fps;
  }
  function reset(){
    quiet();
    ticket++;
    current=null;
    front.reset();
    movie.reset(true);clip=null;get('movie').disabled=true;
    for(const field of get('writing').querySelectorAll('input,textarea'))field.value=field.defaultValue;
    root.hidden=true;
    video.removeAttribute('src');
    video.load();
    if(url)URL.revokeObjectURL(url);
    url=null;
    get('source').removeAttribute('href');
    canvas.width=0;
    get('clock').textContent='';
    time.removeAttribute('aria-valuetext');
    strip.clearRect(0,0,strip.canvas.width,strip.canvas.height);
    file.value='';
    texture=local=null;
    art.querySelector('[value="local"]')?.remove();
    status.textContent='';
  }
  function defaults(){
    edit.clear();
    for(const key of keys){
      const input=get(key);
      input.value=input.defaultValue;
      get(key+'-text').textContent=input.value+'%';
    }
    grid.checked=original.checked=false;
    paint();
  }
  function start(data,fields,{copy,settings:proposal,notes,saved}={}){
    if(data.mark!==Number(fields.get('mark')??fields.get('frame'))||data.fps!==Number(fields.get('rate')))throw Error('Reopen the selected frame.');
    reset();
    if(data.method!=='surface'||data.mesh?.frames?.length!==data.frames||
      data.mark!==data.mesh.reference_frame+data.first)throw Error('Open a new track on this frame.');
    const {mesh,first,frames,mark}=data;
    const {width,height}=mesh;
    const missed=mesh.frames.filter(f=>!f.vertices);
    time.max=String(frames-1);
    index=mesh.reference_frame;
    time.value=String(index);
    if(saved?.local){
      art.add(new Option('My PNG','local'));
      local=saved.local;
    }
    art.value=saved?.artwork??proposal?.motif??'star';
    texture=local??ink.preset(art.value);
    const team=get('team');
    team.replaceChildren();team.hidden=!notes;
    if(notes){
      const details=notes.cloneNode(true);
      details.open=false;
      team.append(details);
    }
    if(copy)for(const key of ['prompt','action','found','missed'])get(key).value=copy[key];
    defaults();
    if(proposal)for(const [key,field] of [['scale','printSize'],['opacity','printAlpha'],['shade','printLight']]){
      get(key).value=proposal[field];
      get(key+'-text').textContent=get(key).value+'%';
    }
    if(saved){
      for(const key of keys){
        get(key).value=String(saved.settings[key]);
        get(key+'-text').textContent=get(key).value+'%';
      }
      movie.restore(saved.shots,saved.span);
    }
    get('still').disabled=get('play').disabled=true;
    get('gap').hidden=!missed.length;
    get('gap').onclick=()=>seek(missed[0].frame);
    get('report').textContent=(frames-missed.length)+' of '+frames+' pictures tracked · f'+first+'–'+(first+frames-1)+'. '+
      (missed.length?'Red marks a gap. The artwork hides there. Try a more textured patch or a new reference frame.':
        'Check a corner of the print as the surface moves. Watch for objects crossing in front.');
    canvas.width=width;canvas.height=height;
    current=data;
    front.reset(data,saved?.foreground);
    clip=saved?.clip??new Blob([Uint8Array.from(atob(data.movie),c=>c.charCodeAt(0))],{type:'video/mp4'});
    url=URL.createObjectURL(clip);
    get('source').href=url;
    get('source').download='plate-f'+first+'.mp4';
    video.onloadedmetadata=()=>{
      if(current!==data)return;
      if(video.videoWidth!==width||video.videoHeight!==height){status.textContent='These picture dimensions changed. Reopen the shot.';return;}
      seek(mark-first);
      get('play').disabled=get('movie').disabled=false;
    };
    video.src=url;
    root.hidden=false;
    get('title').focus({preventScroll:true});
    get('title').scrollIntoView({block:'nearest'});
  }
  video.onseeked=()=>sync(video.currentTime);
  video.onloadeddata=()=>sync(video.currentTime);
  video.onplay=()=>{stop();get('play').textContent='Pause';advance();};
  video.onpause=()=>{stop();sync(video.currentTime);};
  video.onerror=()=>{if(current)status.textContent='This clip could not play. Choose a shorter section.';};
  time.oninput=()=>seek(Number(time.value));
  get('play').onclick=async()=>{
    if(!current)return;
    if(!video.paused){quiet();return;}
    if(index>=current.frames-1||video.ended)video.currentTime=0;
    try{await video.play();}catch{if(current)status.textContent='Tap Play to try again.';}
  };
  get('ref').onclick=()=>seek(current.mesh.reference_frame);
  get('again').onclick=()=>{reset();back();};
  get('reset').onclick=defaults;
  get('mesh').onclick=()=>download(new Blob([JSON.stringify(current.mesh)],{type:'application/json'}),'surface-f'+current.first+'.json');
  get('movie').onclick=()=>{
    if(!current||!clip||!texture)return;
    quiet();
    movie.exportMovie(current,clip,texture,{...settings(),foreground:front.keys()});
  };
  get('still').onclick=()=>{
    if(!current||video.seeking||video.readyState<2)return;
    quiet();paint(false,false);
    const name='print-f'+(index+current.first)+'.png';
    canvas.toBlob(blob=>{if(blob)download(blob,name);else status.textContent='The frame did not save. Try again.';});
    paint();
  };
  for(const key of keys)get(key).oninput=()=>{
    get(key+'-text').textContent=get(key).value+'%';
    paint();
  };
  grid.onchange=original.onchange=()=>paint();
  let local;
  art.onchange=()=>{
    edit.clear();
    ticket++;
    texture=art.value==='local'?local:ink.preset(art.value);
    get('movie').disabled=false;
    status.textContent='';original.checked=false;
    paint();
  };
  file.onchange=async()=>{
    const input=file.files[0];
    if(!input)return;
    const req=++ticket;
    get('movie').disabled=true;
    const active=()=>ticket===req&&!!current;
    try{
      const result=await ink.png(input,active);
      if(!active())return;
      local=texture=result;
      if(!art.querySelector('[value="local"]'))art.add(new Option('My PNG','local'));
      art.value='local';
      original.checked=false;status.textContent='Using your PNG in this browser.';
      paint();
    }catch(error){if(active())status.textContent=error.message;}
    finally{if(active()){file.value='';get('movie').disabled=false;}}
  };
  function resume(saved){
    const {mark,fps}=saved.data;
    start(saved.data,new URLSearchParams({mark,rate:fps}),{copy:saved.words,saved});
  }
  return {start,resume,reset,quiet};
}
