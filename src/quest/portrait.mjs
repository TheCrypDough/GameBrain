import {faceTarget} from '../figure/stage-acting.mjs';
import {channels} from '../figure/poses.mjs';
import {moves} from '../figure/recipe.mjs';
import {costume} from './costume.mjs';
import {moods,response} from './replies.mjs';

const peak=13;
// Only the role's public outfit travels with the game. Rehearsal and
// play use the same new pose, independent of any private performance.
export function replyPose(figure,face){
  const [corners,brow,lift]=face==='still'?[0,0,0]:faceTarget(face);
  const pose={corners,brow,lift};
  const values=channels.map(([key])=>Math.round(100*(pose[key]??0)));
  return {...figure,motion:'still',face:'steady',travel:false,
    poses:{still:{frames:moves.still[1],keys:[[peak,'hold',...values]]}}};
}

export function portrait(canvas,cast){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let monitor,prior='',frame=0,revision=0,failed=false;
  let active='',read=null,width,redraw;
  const trial=canvas.hasAttribute('data-q-try-face');
  canvas.closest('[data-lv-game]').addEventListener('gb-quest-voice',({detail})=>{
    if(detail.preview!==trial||!active||failed||detail.read&&detail.cue!==active)return;
    read=detail.read; width=detail.width;
    redraw?.();
  });
  reduced.addEventListener('change',()=>redraw?.());
  async function show(d,cue,again=false){
    if(failed)return;
    if(active!==cue){active=cue;read=null;}
    if(!cue){
      prior='';revision++;cancelAnimationFrame(frame);canvas.hidden=true;redraw=null;
      return;
    }
    const {role,face}=response(d,cue);
    const figure=costume(role,cast);
    const key=JSON.stringify([role,face,figure]);
    if(key===prior&&!again)return;
    prior=key;redraw=null;
    const turn=++revision;
    cancelAnimationFrame(frame);
    function fallback(){
      if(turn!==revision)return;
      failed=true;redraw=null;read=null;canvas.hidden=true;monitor?.close();monitor=null;
    }
    try{
      if(!monitor){
        const {viewer}=await import('../figure/viewer.mjs');
        if(turn!==revision)return;
        monitor=viewer(canvas);
      }
      const take=replyPose(figure,face);
      monitor.build(take);
      const start=performance.now();
      function draw(now){
        if(turn!==revision)return;
        const time=reduced.matches||face==='still'?peak/24:Math.min(peak/24,Math.max(0,now-start)/1000);
        const speaking=read&&!reduced.matches;
        const jaw=speaking?read()/100:0,lipWidth=speaking?width()/100:1;
        try{
          monitor.draw(take,{time,yaw:role==='keeper'?-9:9,pitch:3,zoom:2.5,portrait:true,guides:false,jaw,lipWidth},
            {w:280,h:280},true);
          canvas.hidden=false;
          if(time<peak/24||speaking)frame=requestAnimationFrame(draw);
        }catch{fallback();}
      }
      canvas.setAttribute('aria-label',moods[face]);
      redraw=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);};
      draw(start);
    }catch{fallback();}
  }
  window.addEventListener('pagehide',event=>{
    if(!event.persisted){
      revision++;cancelAnimationFrame(frame);monitor?.close();monitor=null;read=null;redraw=null;
    }
  });
  return show;
}
