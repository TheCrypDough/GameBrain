// Whole-frame timing shared by the preview, browser encoder and
// Bloodshot v1 transform keys. A line always holds for at least half its run.
export const motions={fade:'Fade',rise:'Rise',push:'Move closer'};
export const paces={quick:'Quick',even:'Medium',slow:'Slow'};
export function hasMotion(card){
  return Object.hasOwn(card,'motion')||Object.hasOwn(card,'pace');
}

export function timing(card,fps){
  const length=card.until-card.first;
  const seconds={quick:.14,even:.28,slow:.5};
  const enter=card.motion&&length>=5?Math.min(Math.round(seconds[card.pace]*fps),Math.floor(length*.3)):0;
  const leave=Math.min(Math.ceil(enter*.7),Math.floor(length*.2));
  return {enter,leave,hold:length-enter-leave};
}

export function movement(card,fps,box,height){
  const {enter,leave}=timing(card,fps);
  if(!enter)return;
  const end=card.until-card.first-1;
  const smooth=(at,value)=>({at,value,ease:'smooth'});
  const toward=(from,to)=>[smooth(0,from),{at:enter,value:to}];
  const transform={opacity:[...toward(.2,1),smooth(end-leave,1),{at:end,value:.2}]};
  if(card.motion==='rise'){
    const offset=Math.max(0,Math.min(Math.round(box.h*.36),height-box.h-box.y));
    transform.ty=toward(offset,0);
  }else if(card.motion==='push'){
    transform.scale_x=transform.scale_y=toward(.84,1);
  }
  return transform;
}

function sample(keys,frame){
  let a=keys[0];
  if(frame<=a.at)return a.value;
  for(let i=1;i<keys.length;i++){
    const b=keys[i];
    if(frame<b.at){
      const t=(frame-a.at)/(b.at-a.at);
      const x=a.ease==='smooth'?t*t*(3-2*t):t;
      return a.value+x*(b.value-a.value);
    }
    a=b;
  }
  return a.value;
}

// Apply the same transform about the center of the backing and the words.
export function moveWords(ctx,box,frame){
  const keys=box.transform;
  if(!keys)return;
  const i=frame-box.first;
  ctx.globalAlpha=sample(keys.opacity,i);
  if(keys.ty)ctx.translate(0,sample(keys.ty,i));
  if(keys.scale_x){
    const x=box.x+box.w/2,y=box.y+box.h/2;
    ctx.translate(x,y);
    ctx.scale(sample(keys.scale_x,i),sample(keys.scale_y,i));
    ctx.translate(-x,-y);
  }
}
