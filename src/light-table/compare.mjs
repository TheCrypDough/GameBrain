import {paceLine} from './held-pace.mjs';
import {comparePlans,position} from './reading.mjs';
import {draw} from './pictures.mjs';
import {get} from './view.mjs';

function screen(panel,time,pictures){
  const canvas=get(panel),ctx=canvas.getContext('2d');
  const ratio=Math.min(1,590/Math.max(time.width,time.height));
  canvas.width=Math.round(time.width*ratio);canvas.height=Math.round(time.height*ratio);
  const duration=(time.frames/time.fps).toFixed(2)+'s';
  get(panel+'-total').textContent=time.frames+'f · '+time.fps+' fps · '+duration;
  let active=-1;
  return seconds=>{
    const {row,frame,finished}=position(time,seconds);
    if(active!==row.index){
      ctx.clearRect(0,0,canvas.width,canvas.height);
      draw(ctx,time,row,pictures,canvas.width,canvas.height);
      active=row.index;
    }
    get(panel+'-at').textContent=(finished?'End':'Frame '+frame)+' · Step '+(row.index+1);
    return row.index;
  };
}

export function compareDesk(getState,selected,pause){
  const dialog=get('compare-time'),clock=get('compare-clock'),play=get('compare-play');
  let action=null,offset=0,length=0,paint;
  function stop(){
    if(action!==null)cancelAnimationFrame(action);
    action=null;
    play.textContent='Play both';
  }
  play.onclick=()=>{
    if(action!==null)return stop();
    if(offset>=length)offset=0;
    const start=performance.now(),origin=offset;
    play.textContent='Pause';
    function tick(now){
      const seconds=Math.max(0,(now-start)/1000)+origin;
      paint(Math.min(length,seconds));
      if(seconds>=length)stop();
      else action=requestAnimationFrame(tick);
    }
    action=requestAnimationFrame(tick);
  };
  clock.oninput=()=>{stop();paint(Number(clock.value)*length/1000);};
  dialog.onclose=()=>{stop();paint=null;};
  get('compare-close').onclick=()=>dialog.close();
  get('compare-adopt').onclick=()=>{
    dialog.close();
    get('accept').click();
  };
  get('compare').onclick=()=>{
    pause();stop();
    const state=getState(),offer=selected(),result=comparePlans(state,offer);
    if(!result)return;
    const {a,b,fit}=result;
    const rule=get('compare-fixed');
    rule.hidden=!offer.pace;
    rule.textContent=offer.pace?'Your direction · '+paceLine(offer.pace):'';
    length=result.length;
    const left=screen('original',a,state.pictures),right=screen('alternate',b,state.pictures);
    const lines=fit.map(({hold,note},i)=>{
      const item=document.createElement('button');item.type='button';item.className='quiet';
      const old=a.exposures[i];
      item.textContent=(i+1)+' · '+old.hold+'f → '+hold+'f';
      item.onclick=()=>{stop();paint(b.exposures[i].start/b.fps);};
      item.title=note;
      if(offer.pace?.step===i+1){item.dataset.held='';item.textContent+=' · Fixed';}
      return item;
    });
    get('compare-steps').replaceChildren(...lines);
    let last=-1;
    paint=seconds=>{
      offset=seconds;
      clock.value=Math.round(seconds*1000/length);
      get('compare-now').textContent=seconds.toFixed(2)+'s';
      left(seconds);
      const index=right(seconds);
      if(index===last)return;
      if(last>=0)lines[last].removeAttribute('aria-current');
      lines[index].setAttribute('aria-current','step');last=index;
      get('compare-cue').textContent=fit[index].note;
    };
    get('compare-adopt').hidden=get('accept').disabled;
    const same=a.fps===b.fps&&fit.every((step,i)=>step.hold===a.exposures[i].hold);
    get('compare-adopt').textContent=same?'Keep Animator credit':'Try proposed timing';
    get('compare-same').hidden=!same;
    paint(0);dialog.showModal();dialog.scrollTop=0;
  };
}
