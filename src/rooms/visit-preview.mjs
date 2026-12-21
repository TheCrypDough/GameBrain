// Keep a fixed ceiling on raw RGBA for the whole camera pass. Renderer,
// draw surfaces and any held still have their own separate cost.
export function previewSize(w,h,count,compact){
  const limit=(compact?24:48)*1024*1024;
  const ratio=Math.min(1,Math.sqrt(limit/(4*w*h*count)));
  const width=Math.max(1,Math.floor(w*ratio)),height=Math.max(1,Math.floor(h*ratio));
  return {width,height,bytes:width*height*4*count};
}

// The tab owns the preview. No recorder, codec, URL or persistent cache.
// Only the player clock decides which frame is currently playing.
export function filmPreview($,frames,paint,refresh,dimensions){
  const preview=$('preview'),panel=$('smoother'),button=$('prepare'),meter=$('meter');
  const count=frames.length;
  let sheet,task,screen,ctx;
  const size=()=>{
    const {x,y,small}=dimensions();
    return previewSize(x,y,count,small);
  };
  const enabled=()=>count>0&&$('layer').value==='photo'&&document.body.dataset.mode==='film';
  function describe(message=''){
    panel.hidden=!enabled();
    if(panel.hidden)return;
    const {width,height,bytes}=size();
    $('preparation').textContent=count+' frames · '+width+' × '+height+' · '+(bytes/1048576).toFixed(1)+' MiB';
    $('progress').textContent=message;
    $('use-preview').hidden=!sheet;
    meter.hidden=!task;
    button.textContent=task?'Cancel preparation':sheet?'Clear preview':'Prepare playback';
  }
  function stop(message){
    if(task){
      cancelAnimationFrame(task.next);
      task=null;
      refresh();
    }
    if(!sheet){
      screen=null;
      preview.width=preview.height=1;
    }
    describe(message);
  }
  function clear(message){
    sheet=null;
    stop(message);
  }
  function check(){
    if(!screen)return;
    const {x,y,small}=dimensions();
    if(screen.x!==x||screen.y!==y||screen.small!==small)
      clear('Size changed. Prepare again at the new size.');
  }
  function prepare(){
    if(!enabled()||!$('notes').open)return;
    if(task)return stop('Cancelled. Your frame is unchanged.');
    if(sheet)return clear('Preview cleared.');
    const {width,height,bytes}=size();
    screen=dimensions();
    meter.max=count;meter.value=0;
    const loading={images:[],bytes};
    task=loading;
    describe('Keep this window open while the frames render.');
    function step(){
      if(task!==loading)return;
      if(!$('notes').open||document.hidden||!enabled())return clear('Preparation stopped.');
      check();
      if(!task)return;
      try{
        const i=loading.images.length;
        if(i===0){
          preview.width=width;preview.height=height;
          ctx=preview.getContext('2d',{willReadFrequently:true,alpha:false});
        }
        ctx.drawImage(paint(frames[i],width,height),0,0);
        loading.images.push(ctx.getImageData(0,0,width,height));
        meter.value=i+1;
        if(i+1===count){
          sheet=loading;task=null;
          describe('Ready. You can use the preview again while this tab stays open.');
          refresh();
        }else loading.next=requestAnimationFrame(step);
      }catch{
        clear('Could not prepare this view. Close this window to play live.');
      }
    }
    loading.next=requestAnimationFrame(step);
  }
  button.onclick=prepare;
  $('notes').addEventListener('close',()=>{if(task)clear('Preparation stopped.');});
  document.addEventListener('visibilitychange',()=>{if(task&&document.hidden)clear('Preparation stopped.');});
  window.addEventListener('resize',()=>{if(screen)check();else describe();});
  window.addEventListener('pagehide',()=>clear());
  return {
    describe,clear,check,
    get preparing(){return !!task;},
    get ready(){return !!sheet;},
    show(index){
      if(!sheet||!sheet.images[index])return null;
      try{
        ctx.putImageData(sheet.images[index],0,0);
        return {canvas:preview,bytes:sheet.bytes};
      }catch{
        clear('Could not show this preview. Playing live.');
        return null;
      }
    }
  };
}
