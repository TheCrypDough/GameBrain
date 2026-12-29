import {paint,spriteFrame} from './draw.mjs';

// Placement preview is local to the selected picture, even when that
// picture falls between exposures. The ghost never enters an export.
export function registration({key,at,art,read,selection,commit,lock}){
  const canvas=at('place'),ghost=at('ghost'),panel=at('framing');
  const layer=document.createElement('canvas');
  let drag;
  function preview(){
    const shot=read(),{pose,prior,bg}=selection();
    canvas.hidden=!shot||!pose;
    ghost.disabled=!prior;
    if(canvas.hidden||!panel.open)return;
    const tracks=new Map();
    if(art.tracks.has('background'))tracks.set('background',art.tracks.get('background'));
    if(!bg)tracks.set('shot',[pose]);
    paint(canvas,key,shot,shot.cells[0],true,{fit:art.fit,tracks});
    if(prior&&ghost.checked){
      const c=canvas.getContext('2d');
      paint(layer,key,shot,shot.cells[0],false,{fit:art.fit,tracks:new Map([['shot',[prior]]])});
      c.save();
      c.globalAlpha=.32;
      c.drawImage(layer,0,0);
      c.restore();
    }
  }
  panel.ontoggle=preview;
  ghost.onchange=preview;
  canvas.onpointerdown=event=>{
    if(drag||!event.isPrimary||event.button!==0||lock())return;
    const {pose,bg}=selection(),shot=read();
    if(!pose||!shot)return;
    const rect=canvas.getBoundingClientRect();
    let w=rect.width,h=rect.height;
    if(key==='spritegrid'&&!bg){
      const s=shot.settings;
      const {u}=spriteFrame(s,canvas.width,canvas.height);
      w*=s.width*u/canvas.width;
      h*=s.height*u/canvas.height;
    }
    canvas.setPointerCapture(event.pointerId);
    drag={pose,id:event.pointerId,x:pose.x,y:pose.y,w,h,sx:event.clientX,sy:event.clientY};
  };
  const bound=n=>Math.max(-100,Math.min(100,Math.round(n)));
  canvas.onpointermove=event=>{
    if(event.pointerId!==drag?.id||drag.pose!==selection().pose||lock())return;
    const {x,y,w,h,sx,sy,pose}=drag;
    // Keep the saved pose unchanged until pointer-up. A cancelled gesture
    // or an intervening selection change can never alter another picture.
    drag.next={x:bound(x+(event.clientX-sx)*100/w),y:bound(y+(event.clientY-sy)*100/h)};
    const old={x:pose.x,y:pose.y};
    try{
      Object.assign(pose,drag.next);
      preview();
    }finally{Object.assign(pose,old);}
  };
  function finish(event,accept){
    if(event.pointerId!==drag?.id)return;
    const {pose,next}=drag;
    drag=null;
    if(accept&&next&&pose===selection().pose&&!lock()){
      Object.assign(pose,next);
      commit();
    }else preview();
  }
  canvas.onpointerup=event=>finish(event,true);
  canvas.onlostpointercapture=canvas.onpointercancel=event=>finish(event,false);
  return preview;
}
