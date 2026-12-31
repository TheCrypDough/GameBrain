import {clipExport} from './clip-export.mjs';
import {clipPlayer} from './clip-player.mjs';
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
  const video=get('clip'),wipe=get('wipe'),line=get('image-line');
  const draw=display.getContext('2d'),input=raw.getContext('2d',{willReadFrequently:true});
  const output=result.getContext('2d');
  let pixels,scheduled=0,sequence=0,clipURL,loading=false;
  const player=clipPlayer({get,failed,waiting(){loading=get('png').disabled=true;},show(video,moving){
    capture('Local clip',video,video.videoWidth,video.videoHeight,moving);
  }});
  const writer=clipExport(get,look,player);
  function drawSplit(){
    if(!pixels)return;
    draw.clearRect(0,0,display.width,display.height);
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

  function resize(canvas,width,height){
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
  }
  function capture(description,medium,width,height,moving=false){
    if(medium){
      if(!width || !height || width*height>64000000)throw new Error('Choose a frame under 64 megapixels.');
      const side=moving?720:1920,limit=moving?230400:2073600;
      const factor=Math.min(1,side/Math.max(width,height),Math.sqrt(limit/(width*height)));
      resize(raw,Math.max(1,Math.round(width*factor)),Math.max(1,Math.round(height*factor)));
      input.clearRect(0,0,raw.width,raw.height);
      input.drawImage(medium,0,0,raw.width,raw.height);
    }else lightStudy(raw);
    pixels=input.getImageData(0,0,raw.width,raw.height);
    resize(display,raw.width,raw.height);resize(result,raw.width,raw.height);
    const label=(moving?'Muted · Fast preview':description)+' · '+raw.width+' × '+raw.height;
    if(line.textContent!==label)line.textContent=label;
    if(!moving)swatches();
    loading=false;get('png').disabled=moving;
    if(scheduled)cancelAnimationFrame(scheduled);
    render();
  }
  function stopClip(){
    player.reset();writer.reset();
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
    clipURL=url;player.open(url);
  }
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
    if(clip)writer.open(item);
  };
  get('png').onclick=()=>{
    if(loading||get('png').disabled)return;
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
  return {
    render:request,
    still(image,number){
      stop();
      const label='Shot '+number+' · Original B';
      const option=new Option(label,'local',true,true);
      option.dataset.local='';source.add(option);
      capture(label,image,image.width,image.height);
      return pixels;
    },
    frame(){player.pause();return loading||clipURL&&(video.seeking||video.readyState<2)?null:pixels;}
  };
}
