import {lightStudy} from './study.mjs';
import {gradePixels} from './grade.mjs';
import {startingLook} from './profiles.mjs';

const make=()=>document.createElement('canvas');
function graded(image,look){
  const {width,height,data}=image;
  return new ImageData(gradePixels(data,width,height,look),width,height);
}

export function monitor(root,get,look,download){
  const raw=make(),result=make(),display=get('display'),source=get('source'),file=get('file');
  const video=get('clip'),seek=get('seek'),wipe=get('wipe'),line=get('image-line');
  const draw=display.getContext('2d'),input=raw.getContext('2d',{willReadFrequently:true});
  const output=result.getContext('2d');
  let pixels,scheduled=0,sequence=0,clipURL,clipFrame,loading=false;
  function drawSplit(){
    if(!pixels)return;
    draw.drawImage(result,0,0);
    const w=Math.round(display.width*Number(wipe.value)/100);
    if(w>0){
      draw.clearRect(0,0,w,display.height);
      draw.drawImage(raw,0,0,w,display.height,0,0,w,display.height);
      if(w<display.width){
        draw.fillStyle='#10141b';draw.fillRect(w-2,0,2,display.height);
        draw.fillStyle='#fff';draw.fillRect(w,0,2,display.height);
      }
    }
  }
  function render(){
    scheduled=0;
    if(pixels)output.putImageData(graded(pixels,look),0,0);
    drawSplit();
  }
  function request(){
    if(!scheduled)scheduled=requestAnimationFrame(render);
  }
  wipe.oninput=drawSplit;
  get('before').onclick=()=>{wipe.value='100';drawSplit();};
  get('after').onclick=()=>{wipe.value='0';drawSplit();};

  function capture(description,medium,width,height){
    if(medium){
      if(!width || !height || width*height>64000000)throw new Error('Choose a frame under 64 megapixels.');
      const factor=Math.min(1,1920/Math.max(width,height),Math.sqrt(2073600/(width*height)));
      raw.width=Math.max(1,Math.round(width*factor));raw.height=Math.max(1,Math.round(height*factor));
      input.drawImage(medium,0,0,raw.width,raw.height);
    }else lightStudy(raw);
    pixels=input.getImageData(0,0,raw.width,raw.height);
    display.width=result.width=raw.width;display.height=result.height=raw.height;
    line.textContent=description+' · '+raw.width+' × '+raw.height;
    swatches();
    loading=get('png').disabled=false;
    request();
  }
  function stopClip(){
    clearTimeout(clipFrame);clipFrame=0;
    video.onloadeddata=video.onseeked=video.onerror=null;
    if(clipURL){
      video.removeAttribute('src');video.load();
      URL.revokeObjectURL(clipURL);clipURL=null;
    }
    get('seek-row').hidden=true;
  }
  function stop(){
    ++sequence;
    stopClip();
    source.querySelector('[data-local]')?.remove();
    loading=get('png').disabled=true;
    line.textContent='Reading the frame…';
  }
  function failed(message){
    stop();source.value='';capture('Light study');
    line.textContent=message+' Showing the light study.';
  }
  function preview(url,clip=false,local=false){
    stop();
    if(!url)return capture('Light study');
    const ticket=sequence;
    if(local){
      const option=new Option(clip?'Local clip':'Local image','local',true,true);
      option.dataset.local='';source.add(option);
    }
    if(!clip){
      const image=new Image();
      image.src=url;
      image.decode().then(()=>{
        if(ticket===sequence)capture(local?'Local image':'Project image',image,image.naturalWidth,image.naturalHeight);
      }).catch(()=>{
        if(ticket===sequence)failed('Could not open this image. Try a smaller PNG, JPEG or WebP.');
      }).finally(()=>{if(local)URL.revokeObjectURL(url);});
      return;
    }
    clipURL=url;
    function frame(){
      if(sequence!==ticket || video.seeking || video.readyState<2 || clipFrame)return;
      try{
        if(!Number.isFinite(video.duration)||video.duration<=0)throw new Error();
        capture('Local clip',video,video.videoWidth,video.videoHeight);
        get('time').textContent=video.currentTime.toFixed(2)+'s';
      }catch{failed('Choose a smaller clip this browser can decode.');}
    }
    video.onloadeddata=()=>{
      seek.max=String(Math.max(0,video.duration-.01));seek.value='0';
      get('seek-row').hidden=false;frame();
    };
    video.onseeked=frame;
    video.onerror=()=>{if(sequence===ticket)failed('This video could not be decoded.');};
    video.src=url;
  }
  seek.oninput=()=>{
    loading=get('png').disabled=true;
    get('time').textContent=Number(seek.value).toFixed(2)+'s';
    clearTimeout(clipFrame);
    clipFrame=setTimeout(()=>{
      clipFrame=0;
      if(video.currentTime===Number(seek.value))video.onseeked();
      else video.currentTime=Number(seek.value);
    },70);
  };
  source.onchange=()=>preview(source.value);
  get('import').onclick=()=>file.click();
  file.onchange=()=>{
    const item=file.files[0];file.value='';
    if(!item)return;
    const clip=['video/mp4','video/webm','video/quicktime'].includes(item.type);
    if(!clip && !['image/png','image/jpeg','image/webp'].includes(item.type)){
      line.textContent='Choose PNG, JPEG, WebP or a supported MP4, WebM or MOV.';return;
    }
    if(!clip && item.size>32*1024*1024){
      line.textContent='Choose an image up to 32 MB.';return;
    }
    preview(URL.createObjectURL(item),clip,true);
  };
  get('png').onclick=()=>{
    if(loading)return;
    if(scheduled){cancelAnimationFrame(scheduled);render();}
    result.toBlob(blob=>{
      if(blob)download(blob,'gamebrain-frame.png');
      else line.textContent='Could not export this frame. Try a smaller source.';
    });
  };
  const thumb=make();
  thumb.width=144;thumb.height=81;
  const brush=thumb.getContext('2d',{willReadFrequently:true});
  function swatches(){
    const scale=Math.min(thumb.width/raw.width,thumb.height/raw.height);
    const w=raw.width*scale,h=raw.height*scale;
    brush.clearRect(0,0,thumb.width,thumb.height);
    brush.drawImage(raw,(thumb.width-w)/2,(thumb.height-h)/2,w,h);
    const sample=brush.getImageData(0,0,thumb.width,thumb.height);
    for(const item of root.querySelectorAll('[data-preset]')){
      const target=item.querySelector('canvas').getContext('2d');
      target.putImageData(graded(sample,startingLook(item.dataset.preset)),0,0);
    }
  }
  capture('Light study');
  return {render:request,frame:()=>loading?null:pixels};
}
