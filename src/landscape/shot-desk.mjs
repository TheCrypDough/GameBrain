import {opening,planMove,playableOpening} from './move-design.mjs';
import {lenses,cameraFrames,fps,maxShots,maxFrames,totalFrames,mark,readShots} from './shots.mjs';

export function mountShots(root,{freeze,pose,paint,restore,changed,invalidate}){
  const el=name=>root.querySelector('[data-shot-'+name+']');
  const desk=el('desk'),player=el('player'),seek=el('seek');
  const seconds=n=>String(Math.round(n/fps*1000)/1000);
  const limit=fps/2;
  let shots=[],selected=0,edits=[],recipe,site;
  let film=[],frame=0,request=0;
  const active=()=>!player.hidden;
  const inform=text=>{el('status').textContent=text;};
  function open(value){
    desk.hidden=!value;
    el('open').setAttribute('aria-expanded',String(value));
  }
  function display(){
    const shot=shots[selected],count=shots.length,total=totalFrames(shots);
    const remaining=maxFrames-total;
    el('open').textContent='Shots · '+count;
    el('preview').hidden=el('end').hidden=el('edit').hidden=!shot;
    el('undo').disabled=!edits.length;
    el('error').textContent='';
    el('landing').hidden=el('series').hidden=el('guide').hidden=!!shots.length;
    el('new').disabled=count>=maxShots||remaining<limit;
    el('total').textContent=seconds(total)+' of 12 s';
    const buttons=shots.map((row,index)=>{
      const btn=document.createElement('button');
      btn.type='button';
      btn.textContent=`${index+1} · ${seconds(row.frames)} s`;
      btn.setAttribute('aria-pressed',String(index===selected));
      btn.onclick=()=>{
        selected=index;
        display();
        el('choices').children[index].focus({preventScroll:true});
        inform('Editing shot '+(index+1)+'. The next mark changes this shot.');
      };
      return btn;
    });
    el('choices').replaceChildren(...buttons);
    if(!shot)return;
    const {start,end,frames,motion}=shot;
    el('end').textContent=`${end?'Replace':'Set'} end · ${selected+1}`;
    el('start').textContent='Replace start · '+(selected+1);
    el('left').disabled=selected===0;
    el('right').disabled=selected===count-1;
    el('lock').disabled=el('motion').disabled=!end;
    el('length').value=seconds(frames);
    const capacity=Math.min(6*fps,remaining+frames);
    el('length').max=seconds(capacity);
    el('frames').value=frames;
    el('frames').max=capacity;
    el('motion').value=motion;
    const lens=`${start.lens}${end&&end.lens!==start.lens?' → '+end.lens:''} mm`;
    const metres=end&&Math.hypot(start.east-end.east,start.north-end.north,start.up-end.up);
    el('detail').textContent=`Shot ${selected+1} · ${lens} · ${end?metres.toFixed(1)+' m between marks':'Stationary'} · ${frames} frames${shot.aim?' · Follows a fixed point until you replace a mark':''}`;
  }
  function reset(file,ground){
    recipe=file;
    site=ground;
    shots=readShots(file);
    edits=[];
    selected=Math.max(0,shots.length-1);
    open(false);
    el('design').open=false;
    display();
    inform(shots.length?'Preview the sequence or select a shot to adjust it.':
      'Start a shot here. Move or change the lens, then set its end. Leave the end unset for a still camera.');
  }
  function change(fn){
    freeze();
    edits.push({shots:structuredClone(shots),selected});
    if(edits.length>20)edits.shift();
    const text=fn(shots[selected]);
    invalidate?.();
    display();
    inform(text||'Updated shot '+(selected+1)+'. Save in the editor to keep your changes.');
    changed(readShots({shots}));
  }
  el('undo').onclick=()=>{
    if(!edits.length)return;
    freeze();
    ({shots,selected}=edits.pop());
    invalidate?.();
    display();
    inform('Undid your last shot edit.');
    changed(readShots({shots}));
  };
  // A mid-zoom takeover can have a focal length between the four
  // authorable lenses. Do not round its view or record an invalid mark.
  function record(fn){
    const view=pose();
    if(!lenses.includes(view.lens)){
      inform('Between lenses. Tap the lens size to choose a fixed lens before recording a camera mark.');
      return;
    }
    change(shot=>fn(mark(view),shot));
  }
  el('new').onclick=()=>record(position=>{
    selected=shots.length;
    shots.push({start:position,frames:Math.min(3*fps,maxFrames-totalFrames(shots)),motion:'ease'});
    return `Shot ${selected+1} starts here. Move and set an end, or leave the camera still. Save in the editor when ready.`;
  });
  el('start').onclick=()=>record((position,shot)=>{shot.start=position;delete shot.aim;});
  el('end').onclick=()=>record((position,shot)=>{shot.end=position;delete shot.aim;});
  el('lock').onclick=()=>change(shot=>{delete shot.end;});
  el('frames').onchange=el('length').onchange=event=>{
    const input=event.target;
    if(!input.checkValidity()||!input.value){
      inform('Choose 12 to '+el('frames').max+' frames at 24 fps.');
      display();
      return;
    }
    change(shot=>{shot.frames=Math.round(input.valueAsNumber*(input===el('length')?fps:1));});
  };
  el('motion').onchange=()=>change(shot=>{shot.motion=el('motion').value;});
  el('drop').onclick=()=>change(()=>{
    shots.splice(selected,1);
    selected=Math.max(0,Math.min(shots.length-1,selected));
    return 'Removed a shot. Undo is available until you leave this view.';
  });
  function reorder(delta){
    change(()=>{
      const [moving]=shots.splice(selected,1);
      selected+=delta;
      shots.splice(selected,0,moving);
      return 'Moved the shot to position '+(selected+1)+'.';
    });
  }
  el('left').onclick=()=>reorder(-1);
  el('right').onclick=()=>reorder(1);
  el('open').onclick=()=>{freeze();open(desk.hidden);};

  function draw(i){
    frame=i;
    const current=film[i];
    seek.value=i;
    const label=`Shot ${current.index+1} · ${i+1} / ${film.length}${current.lift>.01?' · Raised':''}`;
    seek.setAttribute('aria-valuetext',label);
    el('counter').textContent=label;
    paint(current);
  }
  function pause(){
    cancelAnimationFrame(request);
    request=0;
    el('toggle').textContent=frame===film.length-1?'Replay':'Resume film';
  }
  function play(){
    if(frame===film.length-1)draw(0);
    const start=performance.now()-frame*1000/fps;
    el('toggle').textContent='Pause film';
    function tick(now){
      const next=Math.min(film.length-1,Math.max(frame,Math.floor((now-start)*fps/1000)));
      if(next!==frame)draw(next);
      if(next===film.length-1){pause();return;}
      request=requestAnimationFrame(tick);
    }
    request=requestAnimationFrame(tick);
  }
  function close(resume=false){
    pause();
    player.hidden=true;
    root.classList.remove('tr-screening');
    if(resume){
      restore();
      el('preview').focus();
    }
  }
  function preview(first=0){
    if(!shots.length)return;
    freeze();
    film=cameraFrames({...recipe,shots},site);
    root.classList.add('tr-screening');
    player.hidden=false;
    seek.max=film.length-1;
    draw(first);
    el('toggle').focus({preventScroll:true});
    root.scrollTop=0;
    play();
  }
  el('preview').onclick=()=>preview();
  function stage(list){
    if(maxShots-shots.length<list.length||totalFrames(shots)+totalFrames(list)>maxFrames){
      el('error').textContent='Make room first. Up to four shots and 12 seconds fit in a sequence.';
      return;
    }
    el('error').textContent='';
    change(()=>{
      shots.push(...list);
      selected=shots.length-1;
      return list.length===1?'Added the move. Undo it or adjust the camera marks.':
        list.length===2?'The second shot ends where play begins. Undo removes both shots.':'Added three shots. Undo removes this opening.';
    });
    open(true);
    el('design').open=false;
    const first=totalFrames(shots)-totalFrames(list);
    preview(first);
  }
  function design(){
    const setup=Object.fromEntries(Array.from(root.querySelectorAll('[data-direct-field]'),field=>[field.dataset.directField,field.value]));
    stage([planMove(site,setup)]);
  }
  el('add').onclick=design;
  el('landing').onclick=()=>stage(playableOpening(site,recipe.land.landform,root.querySelector('[data-direct-field=travel]').value));
  el('series').onclick=()=>stage(opening(site));
  el('finish').onclick=()=>close(true);
  el('toggle').onclick=()=>request?pause():play();
  seek.oninput=()=>{draw(seek.valueAsNumber);pause();};
  root.addEventListener('cancel',event=>{
    if(active()){
      event.preventDefault();
      close(true);
    }
  });
  function plan(){
    freeze();
    el('design').open=true;
    el('design').querySelector('summary').focus();
    el('design').scrollIntoView({block:'nearest'});
  }
  return {reset,close,pause,active,plan,list:()=>readShots({shots})};
}
