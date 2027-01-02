import {editAngles} from './edit-angles.mjs';
import {replayRate,replayCamera,replayMarks} from './ride-reel.mjs';

// Replay owns its own playhead. Only the live controls can move the craft,
// change the official clock or trigger a cut to a Library scene.
export function replayDesk(root,{mountTrim,get,screen,course,paint,clock,pause,schedule,focus}){
  const panel=get('reel'),bar=get('seek'),play=get('play'),back=get('back');
  const gates=get('gates');
  const marks=get('marks'),angle=get('angle'),status=get('status'),photo=get('still');
  let frames=null,index=0,request=0,start=0,through=0,playing=false;
  const angles=editAngles(get,()=>index,seek);
  const trim=mountTrim?.({get,screen,current:()=>index,preview,stop,draw:render,restore:draw,download});

  function stop(){
    cancelAnimationFrame(request);
    request=0;
    playing=false;
    play.textContent=frames&&index===frames.length-1?'Play again':'Play replay';
  }
  function draw(){
    const ride=frames[index];
    bar.value=String(index+1);
    const note=ride.complete?'Finish':'Next gate '+(ride.next+1);
    get('count').textContent=(index+1)+' / '+frames.length+' · '+ride.elapsed.toFixed(2)+' s · '+note;
    bar.setAttribute('aria-valuetext','Frame '+(index+1)+' of '+frames.length+'. '+note);
    marks.value=String(index);
    if(marks.selectedIndex<0)marks.value='';
    angles.show(index);
    render(index);
  }
  function render(i){
    const ride=frames[i];
    paint(replayCamera(course,ride,angles.angle(i)),{ride,courseVisible:gates.checked},clock+ride.elapsed);
  }
  function run(now){
    request=0;
    if(!frames||!playing)return;
    const to=Math.max(0,Math.min(through,Math.floor((now-start)*replayRate/1000)));
    if(index!==to){
      index=to;
      draw();
    }
    if(index===through)stop();
    else request=requestAnimationFrame(run);
  }
  function seek(to){
    index=to;
    stop();
    draw();
  }
  function close(){
    if(!frames)return;
    angles.close();
    trim?.close();
    frames=null;
    stop();
    marks.replaceChildren();
    panel.hidden=true;
    root.classList.remove('tr-replaying');
    screen.setAttribute('aria-label','Hovercraft chase camera');
    screen.setAttribute('aria-describedby','ride-controls');
  }
  function open(pictures){
    pause();
    frames=pictures;
    root.classList.add('tr-replaying');
    panel.hidden=false;
    screen.setAttribute('aria-label','Time trial replay');
    screen.setAttribute('aria-describedby','ride-replay-help');
    status.textContent='';
    bar.max=String(frames.length);
    const choice=new Option('Pick a moment','');
    choice.disabled=true;
    marks.replaceChildren(choice,...replayMarks(frames).map(([i,label])=>new Option(label,i)));
    angle.value='chase';
    gates.checked=false;
    angles.open(pictures);
    seek(0);
    trim?.open(frames.length);
    play.focus({preventScroll:true});
  }
  function preview(first,last){
    seek(first);
    through=last;
    start=performance.now()-index*1000/replayRate;
    playing=true;
    play.textContent='Pause replay';
    request=requestAnimationFrame(run);
  }
  play.onclick=()=>{
    if(playing)return stop();
    preview(index===frames.length-1?0:index,frames.length-1);
  };
  gates.onchange=()=>seek(index);
  marks.onchange=()=>seek(Number(marks.value));
  bar.oninput=()=>seek(Number(bar.value)-1);
  back.onclick=()=>{close();schedule();focus();};
  photo.onclick=()=>{
    seek(index);
    const name='ride-'+angle.value+'-'+(index+1)+'.png',source=frames;
    screen.toBlob(blob=>{
      if(frames!==source)return;
      if(!blob){status.textContent='Could not save this picture.';return;}
      download(blob,name);
    });
  };
  function download(blob,name){
    const link=document.createElement('a');
    link.download=name;
    link.href=URL.createObjectURL(blob);
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  function dispose(){
    close();
    angles.dispose();
    trim?.dispose();
    play.onclick=gates.onchange=angle.onchange=marks.onchange=bar.oninput=back.onclick=photo.onclick=null;
  }
  return {active:()=>!!frames,open,draw,stop,close,dispose};
}
