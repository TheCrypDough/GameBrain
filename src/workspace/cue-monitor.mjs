import {cueAt} from './screen-cues.mjs';

export function monitor(el,message){
  const view=el('view'),bar=el('seek'),art=el('art'),line=el('line'),play=el('play');
  let cues=[],pos=0,animation,photo=0;
  const duration=()=>cues.at(-1)?.end??0;
  function fit(){
    const safe=el('safe'),warning=el('fit');
    const over=line.textContent&&(line.scrollHeight>safe.clientHeight+1||line.scrollWidth>safe.clientWidth+1);
    warning.hidden=!over;
    warning.textContent=over?'The words run beyond this frame. Shorten the cue or split it into two.':'';
  }
  new ResizeObserver(fit).observe(view);
  function seek(ms){
    pos=Math.min(ms,duration());
    bar.value=pos;
    const time=(pos/1000).toFixed(3)+' s';
    bar.setAttribute('aria-valuetext',time);
    el('time').textContent=time;
    const text=cueAt(cues,pos)?.text??'';
    if(line.textContent!==text){
      line.textContent=text;
      line.hidden=!text;
      fit();
    }
  }
  function pause(){
    cancelAnimationFrame(animation);
    animation=undefined;
    play.textContent=pos===duration()&&pos?'Replay':'Play';
  }
  function run(start,stop){
    pause();
    const origin=performance.now();
    function step(time){
      const now=start+Math.max(0,Math.round(time-origin));
      seek(Math.min(now,stop));
      if(now>=stop){
        pause();
        if(stop<duration()){line.textContent='';line.hidden=true;fit();}
        return;
      }
      animation=requestAnimationFrame(step);
    }
    play.textContent='Pause';
    step(origin);
  }
  bar.oninput=()=>{seek(bar.valueAsNumber);pause();};
  play.onclick=()=>animation===undefined?run(pos<duration()?pos:0,duration()):pause();
  el('choose').onclick=()=>el('photo').click();
  el('reset').onclick=()=>{
    photo++;
    art.hidden=el('reset').hidden=true;
    art.width=art.height=1;
    message('');
  };
  el('photo').onchange=async event=>{
    const file=event.target.files[0];
    event.target.value='';
    if(!file)return;
    const id=++photo;
    message('');
    let image;
    try{
      if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>12*1024*1024)throw Error();
      image=await createImageBitmap(file);
      if(id!==photo)return;
      if(!image.width||!image.height||image.width*image.height>40000000)throw Error();
      const scale=Math.min(1,1600/Math.max(image.width,image.height));
      art.width=Math.max(1,Math.round(image.width*scale));
      art.height=Math.max(1,Math.round(image.height*scale));
      art.getContext('2d').drawImage(image,0,0,art.width,art.height);
      art.hidden=el('reset').hidden=false;
    }catch{
      if(id===photo)message('Choose a PNG, JPG or WebP up to 12 MB and 40 megapixels.');
    }finally{image?.close();}
  };
  return {
    pause,
    show(track,selected,valid){
      pause();
      view.dataset.mode=track.mode;
      view.dataset.frame=track.frame;
      cues=valid?track.cues:[];
      play.disabled=bar.disabled=el('trigger').disabled=!valid;
      bar.max=duration();
      seek(valid?selected.start:0);
      pause();
      if(!valid){line.textContent=selected.text;line.hidden=!selected.text;}
      fit();
      el('trigger').onclick=()=>run(selected.start,selected.end);
    }
  };
}
