import {viewer} from '../figure/viewer.mjs';
import {timing} from '../figure/recipe.mjs';
import {stepFrames} from './rules.mjs';

// Draw the actor in a dedicated transparent layer. A lost or unavailable
// WebGL context should never prevent the creator from playing a draft.
export function actorLayer(){
  const canvas=document.createElement('canvas'),model=viewer(canvas);
  const size={w:384,h:384};
  let last=null,data=null,stamp='';
  function draw(figure,s){
    const move=s.travel?'run':s.shield>=0&&['warning','impact'].includes(s.phase)?'guard':s.countered?'greet':'still';
    if(figure!==last){
      data={...figure,motion:move,travel:false};
      model.build(data);last=figure;stamp='';
    }else if(move!==data.motion){
      data.motion=move;model.retime(data);
    }
    const {seconds}=timing(data);
    const phase=move==='run'?(stepFrames-s.travel)/stepFrames:move==='guard' ? .51 : move==='greet' ? .47 :
      Math.floor(s.total*24/60)/24/seconds%1;
    const yaw=move==='run'?s.x>s.from?-90:90:180-(s.x-1)*22;
    const key=[move,phase,yaw].join('/');
    if(stamp!==key){
      model.draw(data,{yaw,pitch:5,zoom:.96,time:phase*seconds,guides:false},size,true);
      stamp=key;
    }
    return canvas;
  }
  return {draw,close:model.close};
}
