import {gates} from './model.mjs';
import {monitor} from './frame.mjs';
import {pathOf} from './choice.mjs';

export function playScene(root,onPhase=()=>{}){
  const get=k=>root.querySelector('[data-scene="'+k+'"]');
  const canvas=get('stage'),paint=monitor();
  let data,phase='idle',paused=false,clock=0,travel=0,path,exit,frame=-1,last=0,animation;
  let manual=0,auto=0;

  function clear(){
    manual=auto=0;
    cancelAnimationFrame(animation);animation=0;last=0;
  }
  function picture(shot,drawings,n,walk){
    const [w,h]=gates[shot.size];
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    paint(canvas,shot,drawings,n,walk?.camera,walk);
    frame=n;
  }
  function state(){
    const walking=phase==='walk',film=phase==='opening'||phase==='ending';
    get('start').hidden=phase!=='idle'&&phase!=='done';
    get('start').textContent=phase==='done'?'Play again':'Start scene';
    get('reset').hidden=phase==='idle';
    get('pause').hidden=!walking&&!film;
    get('pause').textContent=paused?'Resume':'Pause';
    get('skip').hidden=!film;
    get('skip').textContent=phase==='opening'?'Take control':'Skip ending';
    get('exits').hidden=!walking;
    get('left').disabled=get('right').disabled=paused;
    get('tip').hidden=!walking;
    get('message').textContent=paused?'Paused':phase==='idle'?'Ready to play':walking?data.choice.question:
      phase==='opening'?'Opening':phase==='ending'?exit.label:exit.line;
    root.dataset.phase=phase;
    onPhase(phase);
  }
  function transition(next){
    clear();phase=next;clock=0;paused=false;
    if(phase==='walk'){
      path=pathOf(data.first,data.choice);
      travel=0;
      get('left').textContent='← '+data.choice.left.label;
      get('right').textContent=data.choice.right.label+' →';
      picture(data.first,data.drawings,data.choice.frame);
    }
    if(phase==='opening')picture(data.first,data.drawings,0);
    if(phase==='ending')picture(data.endings[exit.take],data.drawings,0);
    state();
    if(phase!=='idle'&&phase!=='done')wake();
  }
  function finish(){
    const end=data.endings[exit.take];
    if(end)picture(end,data.drawings,end.frames-1);
    transition('done');
  }
  function advance(ms){
    animation=0;
    if(!last)last=ms;
    const dt=Math.max(0,(ms-last)/1000);last=ms;
    clock+=dt;
    if(phase==='opening'){
      const n=Math.floor(clock*data.first.fps);
      if(n>=data.choice.frame)return transition('walk');
      if(n!==frame)picture(data.first,data.drawings,n);
    }else if(phase==='walk'){
      const direction=manual||auto;
      if(direction)travel+=Math.min(.1,dt);
      const reached=path.step(direction,Math.min(.1,dt));
      const view=path.view(travel);
      if(view.travel)picture(data.first,data.drawings,data.choice.frame,view);
      if(reached){
        exit=data.choice[reached];
        if(exit.take===null)return finish();
        return transition('ending');
      }
      if(!direction){last=0;return;}
    }else if(phase==='ending'){
      const end=data.endings[exit.take];
      const n=Math.floor(clock*end.fps);
      if(n>=end.frames)return finish();
      if(n!==frame)picture(end,data.drawings,n);
    }
    wake();
  }
  function wake(){
    if(!animation&&!paused)animation=requestAnimationFrame(advance);
  }
  function pause(force){
    if(phase==='idle'||phase==='done')return;
    paused=force??!paused;
    clear();
    state();if(!paused)wake();
  }
  get('pause').onclick=()=>pause();
  get('skip').onclick=()=>{
    if(phase==='opening')transition('walk');
    else if(phase==='ending')finish();
  };
  function start(info){
    data=info;transition(data.choice.frame?'opening':'walk');
  }
  get('reset').onclick=()=>start(data);
  get('start').onclick=()=>start(data);
  for(const [button,sign] of [['left',-1],['right',1]]){
    get(button).onclick=()=>{if(!paused&&phase==='walk'){manual=0;auto=sign;wake();}};
  }
  const key=event=>['KeyA','ArrowLeft'].includes(event.code)?-1:['KeyD','ArrowRight'].includes(event.code)?1:0;
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.metaKey||event.ctrlKey||event.altKey||event.target.closest('input,textarea,select,dialog,[contenteditable]'))return;
    if(event.target!==document.body&&!root.contains(event.target))return;
    if(phase==='walk'&&key(event)&&!paused){
      event.preventDefault();manual=key(event);auto=0;wake();
    }else if(event.code==='Escape'&&!event.repeat)pause();
  });
  document.addEventListener('keyup',event=>{
    if(manual&&manual===key(event))manual=0;
  });
  window.addEventListener('blur',()=>pause(true));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause(true);});
  return {start,ready(info,frame=0){
    data=info;transition('idle');
    picture(info.first,info.drawings,frame);
  }};
}
