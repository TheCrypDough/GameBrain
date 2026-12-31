import {inviteCamera} from './detail-team.mjs';
import {adjustTrack} from './detail-path.mjs';
import {compose,formats} from './reframe.mjs';

function movieUrl(movie){
  const bytes=Uint8Array.from(atob(movie),c=>c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes],{type:'video/mp4'}));
}

function settings(get){
  return {ratio:get('ratio').value,camera:get('camera').value,zoom:Number(get('zoom').value),
    anchor:Number(get('anchor').value),sound:get('sound').value};
}

export function cameraEditor(root,endpoint){
  const panel=root.querySelector('[data-rf]');
  const get=k=>panel.querySelector('[data-rf-'+k+']');
  const track=k=>panel.querySelector('[data-dt-'+k+']');
  const make=get('make'),cancel=get('cancel'),output=get('output'),movie=get('movie'),status=get('status');
  const picture=get('picture'),receipt=get('receipt'),link=get('link'),save=get('save'),name=get('name');
  const video=track('video'),keep=get('keep'),saved=get('saved'),version=get('version');
  const initial=get('custody').textContent;
  let takeUrl;
  const crew=crewView(root,get,track,()=>path?.draw(),resetFraming,i=>path?.select(i));
  function showVersion(){
    keep.textContent=takeUrl?'Save new version':'Save editable take';
    get('custody').textContent=takeUrl?'Each change shares the same clip. Open an earlier take to try another direction.':initial;
  }
  let source,result,data,request,plan,path,job,lastPoints,keyPoints,keyFrames,before,after;

  function controls(){
    keep.disabled=make.disabled=!plan||!!job;
    cancel.hidden=!job;
    save.disabled=!result||!!job;
    name.disabled=!!job;
  }
  function discard(){
    job?.abort();
    job=null;
    output.hidden=true;
    movie.pause();
    movie.removeAttribute('src');
    movie.load();
    get('file').removeAttribute('href');
    if(result)URL.revokeObjectURL(result.url);
    result=null;
    receipt.textContent='';
    link.removeAttribute('href');
    link.hidden=true;
    status.textContent='';
    controls();
  }
  function explain(){
    const keys=get('camera').value==='keys';
    get('keys').hidden=!keys;
    get('tip').hidden=keys;
    for(const key of ['gap','fill','between'])track(key).hidden=keys;
    get('ease').hidden=keys||get('camera').value==='locked'||!!plan&&plan.missing<=data.frames/3;
    if(!plan){
      get('size').textContent='No crop yet';
      get('note').textContent=keys&&!keyFrames.length?'Choose where the camera starts. Tap the original picture to place your first blue pin.':lastPoints?.some(Boolean)?'Choose less zoom or a larger source.':'Place a point on the picture to frame the shot.';
      picture.hidden=true;
      return;
    }
    picture.hidden=false;
    const {width,height,missing,outside,edges}=plan;
    const options=settings(get),format=formats[options.ratio];
    get('size').textContent=format[2]+' · '+width+' × '+height;
    const notes=[];
    if(options.camera==='locked')notes.push('Camera held from f'+data.mark+' throughout.');
    if(keys)notes.push(keyFrames.length===1?'One pin. Move to another frame and tap again to add a camera move.':keyFrames.length+' pins. The camera eases between them.');
    if(outside)notes.push('Subject outside the crop on '+outside+(outside===1?' frame.':' frames.')+' Try less zoom or Follow each frame.');
    if(!keys&&options.camera!=='locked'&&missing)notes.push(missing+(missing===1?' missing position.':' missing positions.')+' The camera holds at the ends and moves between known positions.');
    if(edges)notes.push('The picture edge limits placement on '+edges+(edges===1?' frame.':' frames.'));
    if(!notes.length)notes.push('The marked point stays in view. Check the edges as it moves.');
    get('note').textContent=notes.join(' ');
    if(picture.width!==width||picture.height!==height){
      picture.width=width;
      picture.height=height;
    }
  }
  function draw({brush,scene,points,frame,playing}){
    if(lastPoints!==points){
      lastPoints=points;
      keyPoints=get('camera').value==='keys'?points.map(p=>p?.source==='pin'?p:null):null;
      keyFrames=keyPoints?.flatMap((p,i)=>p?[i]:[])??[];
      plan=compose(data,points,settings(get));
      explain();
      controls();
    }
    crew?.draw({points,frame,scene,playing},data,plan);
    if(keyPoints){
      before=keyFrames.findLast(i=>i<frame);
      after=keyFrames.find(i=>i>frame);
      get('mark').textContent=keyPoints[frame]?'Remove this pin':points[frame]?'Pin this point':'Pin center';
      get('mark').disabled=playing;
      get('back').disabled=playing||before===undefined;
      get('forward').disabled=playing||after===undefined;
    }
    if(!plan){
      picture.getContext('2d').clearRect(0,0,picture.width,picture.height);
      return {keys:keyPoints};
    }
    const {width:w,height:h}=plan;
    const [x,y]=plan.moves[frame];
    brush.beginPath();
    brush.rect(0,0,data.width,data.height);
    brush.rect(x,y,w,h);
    brush.fillStyle='#02050aba';
    brush.fill('evenodd');
    brush.strokeStyle='#bcffed';
    brush.lineWidth=Math.max(1,Math.floor(data.width/400));
    brush.strokeRect(x,y,w,h);
    if(scene.readyState>=2&&!scene.seeking)picture.getContext('2d').drawImage(scene,x,y,w,h,0,0,w,h);
    else picture.getContext('2d').clearRect(0,0,w,h);
    picture.setAttribute('aria-label','Crop at frame '+(data.first+frame)+', '+w+' by '+h+' pixels, '+x+' across and '+y+' down.');
    return {keys:keyPoints};
  }
  function quiet(){
    path?.stop();
    movie.pause();
  }
  function reset(){
    discard();
    path?.dispose();
    if(source)URL.revokeObjectURL(source);
    source=path=lastPoints=plan=data=request=takeUrl=null;
    crew?.reset();
    saved.hidden=true;
    version.removeAttribute('href');
    track('status').textContent='';
  }
  function fromClip(clip,fields,framing={}){
    reset();
    data=clip;
    request=fields;
    source=movieUrl(data.movie);
    takeUrl=root.hasAttribute('data-camera-take')?endpoint:null;
    showVersion();
    const options=clip.settings??{ratio:'vertical',camera:'steady',anchor:4,zoom:100,...framing,sound:fields.get('sound')??'silent'};
    for(const k of ['ratio','camera','zoom','anchor','sound'])get(k).value=String(options[k]);
    get('sound').disabled=fields.get('sound')==='silent';
    name.value=clip.settings?clip.title:'Reframed shot';
    video.muted=get('sound').value==='silent';
    // A film uses the entire motion, including corrections before a playable reveal.
    path=adjustTrack(track,{...data,span:undefined},source,discard,draw);
    controls();
  }
  function resetFraming(){
    discard();
    if(!path)return;
    lastPoints=null;
    video.muted=get('sound').value==='silent';
    path.draw();
  }
  for(const key of ['ratio','camera','zoom','anchor','sound'])get(key).onchange=resetFraming;
  get('back').onclick=()=>{if(before!==undefined)path.select(before)};
  get('forward').onclick=()=>{if(after!==undefined)path.select(after)};
  get('mark').onclick=()=>path.pinHere();
  get('ease').onclick=()=>{
    get('camera').value='keys';
    resetFraming();
    get('mark').focus();
  };
  movie.onplay=()=>path?.stop();
  video.onplay=()=>movie.pause();
  cancel.onclick=()=>{
    const saving=job?.kind;
    job?.abort();
    job=null;
    const target=saving==='pin'?receipt:status;
    target.textContent=saving==='take'?'Stopped waiting. Check saved camera takes before retrying.':
      saving==='pin'?'Stopped waiting. Check the Library before retrying.':'Render canceled.';
    controls();
    (saving==='take'?keep:saving==='pin'?save:make).focus();
  };
  async function submit(kind){
    const pin=kind==='pin',take=kind==='take';
    if(!plan||!path||job||pin&&!result)return;
    quiet();
    if((pin||take)&&!name.value.trim()){
      (pin?receipt:status).textContent='Give the shot a title first.';
      name.focus();
      return;
    }
    if(!pin)discard();
    const task=job=new AbortController();
    task.kind=kind;
    controls();
    const message=pin?receipt:status;
    message.textContent=take?'Saving a private camera take…':pin?'Checking the reviewed MP4 and pinning a copy…':'Rendering a clean MP4 on this Studio host…';
    const spec={...settings(get),proof:data.proof,path:path.edits()};
    if(pin){spec.pin=result.proof;spec.title=name.value.trim();}
    if(take)spec.title=name.value.trim();
    const body=new URLSearchParams(takeUrl?undefined:request);
    body.set(take?'take':'render',JSON.stringify(spec));
    try{
      const response=await fetch(takeUrl??endpoint,{method:'POST',headers:{Accept:'application/json'},body,signal:task.signal,redirect:'error'});
      const out=await response.json();
      if(task!==job)return;
      if(!response.ok)throw Error(out.error||'Check your camera and try again.');
      if(take){
        if(!out.link)throw Error('Check your saved takes.');
        takeUrl=out.link;
        showVersion();
        version.href=takeUrl;
        version.textContent='Open v'+out.version+' and its history';
        if(get('scene')){
          get('scene').href=takeUrl+'/play';
          get('scene').textContent='Make v'+out.version+' playable';
        }
        saved.hidden=false;
        status.textContent='Saved “'+spec.title+'” · v'+out.version;
        version.focus();
        return;
      }
      if(pin){
        if(!out.link)throw Error('Check the Library for this shot.');
        link.href=out.link;
        link.hidden=false;
        receipt.textContent='Pinned “'+spec.title+'” to this project.';
        link.focus();
        return;
      }
      if(out.width!==plan.width||out.height!==plan.height||out.frames!==data.frames||out.fps!==data.fps||!out.proof)
        throw Error('Check the rendered dimensions and frame count.');
      const url=movieUrl(out.movie);
      result={url,proof:out.proof};
      get('file').href=movie.src=url;
      get('file').download='shot-'+spec.ratio+'-'+out.width+'x'+out.height+'.mp4';
      get('spec').textContent=out.width+' × '+out.height+' · '+out.frames+' frames · '+out.fps+' fps · '+
        (out.sound?'Clip sound':spec.sound==='source'?'Silent · no source audio':'Silent');
      output.hidden=false;
      status.textContent='';
      get('ready').focus();
      get('ready').scrollIntoView({block:'start'});
    }catch(error){
      if(task===job)message.textContent=error.message;
    }finally{
      if(task===job){job=null;controls();}
    }
  }
  make.onclick=()=>submit('render');
  keep.onclick=()=>submit('take');
  save.onclick=()=>submit('pin');
  return {fromClip,reset,quiet};
}

const resume=document.querySelector('[data-rf-resume]');
if(resume){
  const endpoint=resume.dataset.rfResume;
  const editor=cameraEditor(resume,resume.hasAttribute('data-camera-take')?endpoint:endpoint+'/reframe');
  const status=resume.querySelector('[data-rf-loading]');
  async function start(){
    try{
      const response=await fetch(endpoint+'/edit',{headers:{Accept:'application/json'},redirect:'error'});
      const data=await response.json();
      if(!response.ok)throw Error(data.error||'Open this saved clip again.');
      editor.fromClip(data,new URLSearchParams());
      resume.querySelector('[data-rf-session]').hidden=false;
      status.hidden=true;
    }catch(error){status.textContent=error.message;}
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)editor.quiet()});
  window.addEventListener('pagehide',()=>editor.quiet());
  start();
}

// Replies carry one menu choice. Compare its crop on the current path,
// leaving sound, positions and rendered bytes alone until the creator acts.
function crewView(root,get,track,redraw,stage,seek){
  const team=root.querySelector('[data-line-team]');
  if(!team)return;
  const desk=get('test'),heading=get('offer'),apply=get('apply'),watch=get('watch'),used=get('used');
  const crop=setup=>[setup.ratio,setup.camera,setup.zoom,setup.anchor].join('/');
  const scrub=get('scrub'),edge=get('edge');
  let choice,last,preview,previous,first;
  scrub.oninput=()=>seek(+scrub.value);
  edge.onclick=()=>{if(first!==undefined)seek(first)};
  function frame(canvas,scene,plan,index){
    canvas.hidden=!plan;
    if(!plan)return;
    const {width,height}=plan;
    const [x,y]=plan.moves[index];
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    const ctx=canvas.getContext('2d');
    if(scene.readyState>=2&&!scene.seeking)ctx.drawImage(scene,x,y,width,height,0,0,width,height);
    else ctx.clearRect(0,0,width,height);
  }
  function close(){
    desk.hidden=true;
    choice=last=preview=null;
  }
  function restore(){
    used.hidden=true;
    previous=null;
  }
  function set(options){
    for(const key of ['ratio','zoom','anchor','camera'])get(key).value=String(options[key]);
    stage();
  }
  inviteCamera(team,reply=>{
    if(!reply.framing)return;
    heading.textContent=reply.author;
    get('reason').textContent=reply.body;
    choice=reply.framing;
    last=preview=null;
    desk.hidden=false;
    redraw();
    heading.focus();
    desk.scrollIntoView({block:'start'});
  });
  watch.onclick=()=>track('play').click();
  get('close').onclick=()=>{
    close();
    team.querySelector('[data-line-apply]').focus();
  };
  apply.onclick=()=>{
    if(!choice||!preview)return;
    previous=settings(get);
    set(choice);
    close();
    used.hidden=false;
    get('undo').focus();
  };
  get('undo').onclick=()=>{
    if(previous)set(previous);
    restore();
    get('camera').focus();
  };
  for(const key of ['ratio','zoom','camera','anchor'])get(key).addEventListener('change',restore);
  return {
    reset(){close();restore();},
    draw({points,frame:index,scene,playing},data,plan){
      if(!choice)return;
      if(points!==last){
        preview=compose(data,points,choice);
        last=points;
      }
      const describe=p=>p?p.width+' × '+p.height+' · '+p.outside+' outside':'No usable position';
      get('difference').textContent='Frame '+(data.first+index)+' · Yours '+describe(plan)+' · Proposal '+describe(preview)+
        '. Counts cover marked positions only.';
      scrub.max=String(data.frames-1);
      scrub.value=String(index);
      scrub.setAttribute('aria-valuetext','Frame '+(data.first+index));
      first=[plan?.firstOutside,preview?.firstOutside].filter(Number.isInteger).sort((a,b)=>a-b)[0];
      edge.hidden=first===undefined;
      if(!edge.hidden)edge.textContent='First outside · f'+(data.first+first);
      watch.disabled=scene.readyState<2&&!playing;
      watch.textContent=playing?'Pause both':'Play together';
      apply.disabled=!preview||crop(settings(get))===crop(choice);
      frame(get('mine'),scene,plan,index);
      frame(get('trial'),scene,preview,index);
    }
  };
}
