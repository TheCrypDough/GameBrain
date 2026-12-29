import {newClip,exposures,timingPlan} from './model.mjs';
import {positionAt,movementRows} from './blocking.mjs';
import {drawCast} from './cast-drawing.mjs';
import {renderer} from './paint.mjs';

// Each side uses the source clock. Stop on the shorter side's final
// drawing, never resample its timing to fill the longer one.
export function compareTakes({root,get,read,choose,stop,locked}){
  const dialog=root.querySelector('[data-compare]');
  if(!dialog)return;
  const draw=renderer();
  const at=get('compare-at'),bar=get('compare-time'),play=get('compare-play'),help=get('compare-check');
  const sides=[0,1].map(i=>{
    const field=key=>dialog.querySelector('[data-side'+key+'="'+i+'"]');
    const pick=field(''),canvas=field('-screen'),note=field('-note'),info=field('-info'),use=field('-use');
    let plan,last;
    function load(){
      const timing=read(Number(pick.value));
      last=null;
      try{
        const raw=timingPlan(timing);
        const {frames}=exposures(raw);
        const seconds=frames/raw.fps;
        // The twelve-pose actor limit only applies to drawing in a batch.
        // Preview individual poses for a longer sheet on the same clock.
        const actor={actor:'courier',theme:'night',scenery:true};
        const clip={...newClip(),fps:raw.fps};
        const poses=movementRows(raw).poses.map(row=>{
          const cue={fps:raw.fps,poses:[row]};
          const result=drawCast(newClip(),cue,actor).clip;
          clip.back=result.back;
          return result.poses[0];
        });
        clip.poses=poses;
        info.textContent=frames+' frames · '+raw.fps+' fps · '+seconds.toFixed(2)+' s';
        const rhythm=JSON.stringify(poses.map(p=>p.hold/raw.fps));
        plan={clip,seconds,rhythm};
      }catch(error){
        plan=null;
        note.textContent='';
        info.textContent=error.message;
      }
      canvas.hidden=!plan;
      return plan?.seconds;
    }
    function paint(time){
      if(!plan)return;
      const {clip,seconds}=plan;
      const index=time>=seconds?clip.poses.length-1:positionAt(clip,time);
      if(last===index)return;
      last=index;
      draw(canvas,clip,index);
      const row=clip.poses[index];
      note.textContent=(index+1)+' · '+row.note+' · '+row.hold+'f';
    }
    use.onclick=()=>{
      const id=Number(pick.value);
      dialog.close();
      choose(id);
      get('plan').focus();
    };
    pick.onchange=refresh;
    return {pick,load,paint,rhythm:()=>plan?.rhythm};
  });
  let duration=0,raf;
  function paint(t){
    bar.value=t;
    at.textContent=t.toFixed(2)+' s';
    for(const side of sides)side.paint(t);
  }
  function pause(){
    cancelAnimationFrame(raf);
    raf=null;
    play.textContent='Play both';
  }
  function refresh(){
    pause();
    const [a,b]=sides.map(side=>side.load());
    const same=sides[0].pick.value===sides[1].pick.value;
    const ready=a&&b&&!same;
    duration=Math.max(a??0,b??0);
    play.disabled=bar.disabled=!ready;
    bar.max=duration||1;
    const delta=Math.abs(a-b);
    help.textContent=same?'Select two different takes.':!ready?
      'Choose the take with a timing error and edit the exposure sheet to compare it.':
      sides[0].rhythm()===sides[1].rhythm()?'Same timing on every drawing. Change the holds on one take to try another rhythm.':
      delta<.00001?'Same length. Scrub to see which pose each take holds longer.':
        'The '+(a>b?'first':'second')+' take runs '+delta.toFixed(2)+' s longer. Check when the action first reads.';
    paint(0);
  }
  play.onclick=()=>{
    if(raf){pause();return;}
    const from=bar.valueAsNumber>=duration?0:bar.valueAsNumber;
    const start=performance.now()-from*1000;
    function tick(now){
      const time=Math.min(duration,(now-start)/1000);
      paint(time);
      if(time>=duration)pause();
      else raf=requestAnimationFrame(tick);
    }
    tick(performance.now());
    if(raf)play.textContent='Pause both';
  };
  bar.oninput=()=>{pause();paint(bar.valueAsNumber);};
  get('compare').onclick=()=>{
    if(locked())return;
    stop();
    const take=get('take'),current=take.selectedIndex;
    for(const [i,{pick}] of sides.entries()){
      pick.replaceChildren(...Array.from(take.options,o=>new Option(o.textContent,o.value)));
      pick.selectedIndex=i?current===0?take.options.length-1:0:current;
    }
    refresh();
    dialog.showModal();
  };
  get('compare-close').onclick=()=>dialog.close();
  dialog.addEventListener('close',pause);
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
}
