import {trackBox,surfaceBox} from './follow-window.mjs';
import {surfaceEditor} from './surface-editor.mjs';
import {comparePaths,movementTips} from './track-review.mjs';
import {playDetail} from './detail-player.mjs';
import {detailMovie,portableScene} from './detail-export.mjs';
import {adjustTrack,correctPath,position} from './detail-path.mjs';

function save(file,filename){
  const a=document.createElement('a');
  a.download=filename;
  a.href=URL.createObjectURL(file);
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}

export function followEditor(panel,form){
  const box=panel.querySelector('[data-dt]');
  const get=key=>box.querySelector('[data-dt-'+key+']');
  const canvas=get('box'),track=get('track'),cancel=get('cancel');
  const status=get('status'),notice=get('notice'),result=get('result');
  let pending,selected,render,path,rehearsal,url,fields,saved,writing,changes=0;
  const hint=get('hint').textContent,method=get('method');
  let trials;
  const art=box.querySelector('[data-surface]')?surfaceEditor(box,()=>{discard();canvas.focus();}):null;
  function explain(){
    const surface=method.value==='surface';
    if(surface&&Number(get('size').value)<32)get('size').value='48';
    get('motion').textContent=surface?'Pick fabric grain, print or seams. Check the surface before trying your artwork.':movementTips[method.value];
    track.textContent=surface?'Track the surface':method.value==='compare'?'Compare paths':'Track this detail';
  }
  method.onchange=()=>{explain();paint();};
  explain();
  let x=500,y=500;
  function paint(){
    if(!selected)return;
    const {width,height}=canvas;
    const pen=canvas.getContext('2d');
    pen.drawImage(selected.image,0,0,width,height);
    const [pw,ph]=selected.picture;
    const boxFor=method.value==='surface'?surfaceBox:trackBox;
    const [px,py,size]=boxFor(pw,ph,x,y,Number(get('size').value));
    const left=px*width/pw,top=py*height/ph,w=size*width/pw,h=size*height/ph;
    pen.beginPath();
    pen.rect(0,0,width,height);
    pen.rect(left,top,w,h);
    pen.fillStyle='#08100e89';
    pen.fill('evenodd');
    pen.strokeStyle='#ffcb83';pen.lineWidth=2;pen.strokeRect(left,top,w,h);
    pen.fillStyle='#ffd391';pen.fillRect(left+w/2-2,top+h/2-2,4,4);
    canvas.setAttribute('aria-label','Selected detail at '+Math.round((left+w/2)*100/width)+'% across and '+
      Math.round((top+h/2)*100/height)+'% down. '+size+' × '+size+' pixels. Use arrow keys to move. Hold Shift for larger steps.');
  }
  function selection(){
    cancel.hidden=true;
    track.disabled=method.disabled=get('size').disabled=false;
    status.textContent='';
  }
  function clearTest(){
    rehearsal?.();
    rehearsal=null;
    get('test').hidden=true;
    notice.textContent='';
  }
  function discard(){
    art?.reset();
    trials?.close();
    trials=null;
    writing?.abort();
    writing=saved=fields=null;
    get('keep').removeAttribute('aria-busy');
    get('saved').hidden=true;
    get('link').removeAttribute('href');
    get('film').removeAttribute('href');
    get('hint').textContent=hint;
    get('keep').textContent='Save in Studio';
    pending?.abort();
    pending=null;
    clearTest();
    path?.dispose();
    path=render=null;
    if(url)URL.revokeObjectURL(url);
    url=undefined;
    get('save').removeAttribute('href');
    result.hidden=true;
    get('setup').hidden=false;
    selection();
  }
  function reset(){
    discard();
    selected=null;
    canvas.width=0;
    box.open=false;
    box.hidden=true;
  }
  function start(data,image){
    reset();
    if(!image)return;
    selected={image,mark:data.mark,fps:data.fps,picture:data.picture};
    canvas.width=image.width;
    canvas.height=image.height;
    x=y=500;
    paint();
    box.hidden=false;
  }
  canvas.onclick=event=>{
    if(pending)return;
    [x,y]=position(canvas,event,1000,1000);
    paint();
  };
  canvas.onkeydown=event=>{
    const axes={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(pending||!Object.hasOwn(axes,event.key))return;
    event.preventDefault();
    const [dx,dy]=axes[event.key],step=event.shiftKey?50:5;
    x=Math.min(1000,Math.max(0,x+dx*step));
    y=Math.min(1000,Math.max(0,y+dy*step));
    paint();
  };
  get('size').onchange=paint;
  cancel.onclick=()=>{discard();track.focus();};
  get('reselect').onclick=()=>{discard();canvas.focus();};
  track.onclick=async()=>{
    if(!selected||pending)return;
    if(form.querySelector('button').disabled){
      status.textContent='Save the edit and inspect this frame again first.';
      return;
    }
    const job=pending=new AbortController();
    track.disabled=method.disabled=get('size').disabled=true;
    cancel.hidden=false;
    status.textContent=method.value==='compare'?'Comparing three paths on the same frames…':'Following the selected area forward and backward from f'+selected.mark+'…';
    const body=new URLSearchParams(new FormData(form));
    body.delete('captions');
    body.set('mark',String(selected.mark));
    const pick=mode=>body.set('follow',[x,y,get('size').value,...mode==='follow'?[]:[mode]].join(','));
    pick(method.value);
    try{
      const response=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},body,
        signal:job.signal,redirect:'error'});
      const data=await response.json();
      if(job!==pending)return;
      if(!response.ok)throw Error(data.error||'Check this shot and try a different part of the picture.');
      if(art&&data.method==='surface'){
        status.textContent='';
        get('setup').hidden=true;
        art.start(data,body);
        return;
      }
      if(data.paths){
        status.textContent='';
        get('setup').hidden=true;
        trials=comparePaths(box,data,(choice,mode)=>{
          trials=null;
          pick(mode);
          fields=body;
          setup(choice);
          get('title').focus();
        },()=>{discard();canvas.focus();});
        return;
      }
      if(data.mark!==selected.mark||data.fps!==selected.fps||data.frames!==data.points?.length)
        throw Error('Check the selected shot and open the frame again.');
      fields=body;
      setup(data);
      get('title').focus({preventScroll:true});
      get('title').scrollIntoView({block:'nearest'});
    }catch(error){
      if(job===pending){discard();status.textContent=error.message;}
    }finally{if(job===pending)pending=null;}
  };

  function setup(data){
    const bytes=Uint8Array.from(atob(data.movie),ch=>ch.charCodeAt(0));
    url=URL.createObjectURL(new Blob([bytes],{type:'video/mp4'}));
    render=data;
    get('save').href=url;
    get('save').download='clip-f'+data.first+'-f'+(data.first+data.frames-1)+'.mp4';
    get('name').value=data.title??('Detail at f'+data.mark);
    if(data.copy)for(const key of ['prompt','found','missed'])get(key).value=data.copy[key];
    box.hidden=false;
    result.hidden=false;
    get('setup').hidden=true;
    selection();
    path=adjustTrack(get,data,url,changed);
    if(!path.points().some(Boolean))status.textContent='No reliable matches. Place a point yourself or choose an area with more detail.';
  }
  function resume(data,link){
    saved=link;
    box.open=true;
    setup(data);
  }
  function changed(){
    changes++;
    clearTest();
    if(saved&&!writing)notice.textContent='Changes are on this page. Save a new version to keep them.';
  }
  get('keep').onclick=async()=>{
    if(writing||!path)return;
    const name=get('name'),title=name.value.trim();
    if(!title){
      name.focus();
      notice.textContent='Name the scene before saving.';
      return;
    }
    const scene=build();
    if(!scene)return;
    const payload={title,copy:scene.copy,proof:render.proof,span:path.span(),path:path.edits()};
    const body=saved?new URLSearchParams():new URLSearchParams(fields);
    body.set('keep',JSON.stringify(payload));
    const stamp=changes;
    const job=writing=new AbortController();
    const button=get('keep');
    button.setAttribute('aria-busy','true');
    notice.textContent=saved?'Saving this version…':'Checking the render and pinning a private copy…';
    try{
      const response=await fetch(saved?saved+'/edit':form.action,{method:'POST',headers:{Accept:'application/json'},
        body,signal:job.signal,redirect:'error'});
      const result=await response.json();
      if(writing!==job)return;
      if(!response.ok||!result.link)throw Error(result.error||'Could not save this version.');
      saved=result.link;
      button.textContent='Save a new version';
      get('hint').textContent='New versions reuse the saved clip and keep earlier work available.';
      get('link').href=saved;
      get('film').href=saved.replace(/\/details\/([a-f0-9-]+)$/u,'/scenes?detail=$1');
      get('link').textContent='Open v'+result.version+' and its history';
      get('saved').hidden=false;
      notice.textContent='Saved in Studio · v'+result.version+(stamp===changes?'':' · Your newer edits are still on this page.');
    }catch(error){
      if(job===writing)notice.textContent=error.message;
    }finally{
      if(job===writing){
        writing=null;
        button.removeAttribute('aria-busy');
      }
    }
  };
  for(const key of ['prompt','found','missed','name'])get(key).oninput=changed;
  function build(){
    if(!path)return;
    path.stop();
    clearTest();
    const copy={};
    for(const key of ['prompt','found','missed']){
      const field=get(key);
      const text=field.value.trim();
      if(!text||text.length>field.maxLength){
        notice.textContent='Write a short prompt and both outcomes first.';
        field.focus();
        return;
      }
      copy[key]=text;
    }
    return detailMovie(render,path.points(),copy);
  }
  get('try').onclick=()=>{
    const scene=build();
    if(!scene)return;
    const preview=get('test');
    preview.hidden=false;
    rehearsal=playDetail(preview,scene,url);
    preview.scrollIntoView({block:'nearest'});
  };
  get('export').onclick=()=>{
    const scene=build();
    if(scene)save(portableScene(scene,render.movie,box.dataset),'playable-f'+scene.first+'.html');
  };
  get('data').onclick=()=>{
    if(!path)return;
    const file=detailMovie(render,path.points());
    save(new Blob([JSON.stringify(file,null,2)+'\n'],{type:'application/json'}),'motion-f'+file.first+'-f'+(file.endExclusive-1)+'.json');
  };
  function quiet(){
    art?.quiet();
    trials?.pause();
    path?.stop();
    get('test').querySelector('video').pause();
  }
  box.addEventListener('toggle',()=>{if(!box.open)quiet()});
  function tryWords(root,copy){
    if(!path)return;
    quiet();
    return playDetail(root,detailMovie(render,path.points(),copy),url);
  }
  function listen(root,proposal){
    quiet();
    const savedPath=correctPath(render.points,render.path,render.span);
    if(proposal?.range&&!savedPath.audition(0,proposal.range))return;
    const video=root.querySelector('[data-dot-movie]');
    video.muted=!!proposal?.muted;
    const finish=playDetail(root,detailMovie(render,savedPath.points(),render.copy),url);
    return ()=>{finish();video.muted=false;};
  }
  function fromClip(data,request){
    reset();
    if(!data.copy)for(const key of ['prompt','found','missed'])get(key).value=get(key).defaultValue;
    fields=request;
    box.open=true;
    setup(data);
    get('reselect').hidden=true;
  }
  return {reset,start,quiet,resume,tryWords,fromClip,listen,useTiming:range=>path.useTiming(range)};
}
