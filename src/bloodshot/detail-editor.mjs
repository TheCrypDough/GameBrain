import {trackBox} from './follow-window.mjs';
import {playDetail} from './detail-player.mjs';
import {detailMovie,portableScene} from './detail-export.mjs';
import {adjustTrack,position} from './detail-path.mjs';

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
  let pending,selected,render,path,rehearsal,url;
  let x=500,y=500;
  function paint(){
    if(!selected)return;
    const {width,height}=canvas;
    const pen=canvas.getContext('2d');
    pen.drawImage(selected.image,0,0,width,height);
    const [left,top,w,h]=trackBox(width,height,x,y,Number(get('size').value));
    pen.beginPath();
    pen.rect(0,0,width,height);
    pen.rect(left,top,w,h);
    pen.fillStyle='#08100e89';
    pen.fill('evenodd');
    pen.strokeStyle='#ffcb83';pen.lineWidth=2;pen.strokeRect(left,top,w,h);
    pen.fillStyle='#ffd391';pen.fillRect(left+w/2-2,top+h/2-2,4,4);
    canvas.setAttribute('aria-label','Selected detail at '+Math.round((left+w/2)*100/width)+'% across and '+
      Math.round((top+h/2)*100/height)+'% down. Use arrow keys to move. Hold Shift for larger steps.');
  }
  function selection(){
    cancel.hidden=true;
    track.disabled=get('size').disabled=false;
    status.textContent='';
  }
  function clearTest(){
    rehearsal?.();
    rehearsal=null;
    get('test').hidden=true;
    notice.textContent='';
  }
  function discard(){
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
    selected={image,mark:data.mark,fps:data.fps};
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
    track.disabled=get('size').disabled=true;
    cancel.hidden=false;
    status.textContent='Following the selected area forward and backward from f'+selected.mark+'…';
    const body=new URLSearchParams(new FormData(form));
    body.delete('captions');
    body.set('mark',String(selected.mark));
    body.set('follow',[x,y,get('size').value].join(','));
    try{
      const response=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},body,
        signal:job.signal,redirect:'error'});
      const data=await response.json();
      if(job!==pending)return;
      if(!response.ok)throw Error(data.error||'Check this shot and try a different part of the picture.');
      if(data.mark!==selected.mark||data.fps!==selected.fps||data.frames!==data.points?.length)
        throw Error('Check the selected shot and open the frame again.');
      const bytes=Uint8Array.from(atob(data.movie),ch=>ch.charCodeAt(0));
      url=URL.createObjectURL(new Blob([bytes],{type:'video/mp4'}));
      render=data;
      get('save').href=url;
      get('save').download='clip-f'+data.first+'-f'+(data.first+data.frames-1)+'.mp4';
      result.hidden=false;
      get('setup').hidden=true;
      selection();
      path=adjustTrack(get,data,url,clearTest);
      if(!data.points.some(Boolean))status.textContent='No reliable matches. Place a point yourself or choose an area with more detail.';
      get('title').focus({preventScroll:true});
      get('title').scrollIntoView({block:'nearest'});
    }catch(error){
      if(job===pending){discard();status.textContent=error.message;}
    }finally{if(job===pending)pending=null;}
  };

  for(const key of ['prompt','found','missed'])get(key).oninput=clearTest;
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
    path?.stop();
    get('test').querySelector('video').pause();
  }
  box.addEventListener('toggle',()=>{if(!box.open)quiet()});
  return {reset,start,quiet};
}
