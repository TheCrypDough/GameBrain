// Saved actions keep their own drawing rate. The game and Godot both
// advance at 60 Hz. A jump that has no falling action runs through its apex.
export function slotFor(run,slots){
  if(!run)return 'idle';
  if(run.onFloor)return run.dx&&slots.run>=0?'run':'idle';
  if(run.vy>=0&&slots.fall>=0)return 'fall';
  return slots.jump>=0?'jump':'idle';
}
export function advanceAction(run,slots){
  if(run.action===undefined){
    run.action='idle';run.actionAt=0;run.actionRetry=0;
  }
  const next=slotFor(run,slots);
  if(next!==run.action||run.retries!==run.actionRetry){
    run.action=next;run.actionAt=run.tick;run.actionRetry=run.retries;
  }
}
export function frameAt({fps,holds},ticks,loop){
  const total=holds.reduce((a,b)=>a+b,0);
  let at=Math.floor(ticks*fps/60);
  at=loop?at%total:Math.min(at,total-1);
  for(let i=0;i<holds.length;i++){
    if(at<holds[i])return i;
    at-=holds[i];
  }
  return 0;
}
export async function loadDrawing({pixels,edge,holds,fps}){
  const bytes=Uint8Array.from(atob(pixels),c=>c.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  const data=new Uint8ClampedArray(await new Response(stream).arrayBuffer());
  const canvas=document.createElement('canvas');
  canvas.width=edge;canvas.height=edge*holds.length;
  canvas.getContext('2d').putImageData(new ImageData(data,edge,canvas.height),0,0);
  return {canvas,edge,holds,fps};
}

export function drawPlayer(ctx,cast,run,x,y){
  const slot=run?.action??'idle',action=cast.actions[cast.slots[slot]];
  const clock=run?run.tick-(run.actionAt??0):0;
  const index=frameAt(action,clock,slot==='idle'||slot==='run'),size=1.32;
  const {edge,canvas}=action;
  ctx.save();ctx.translate(x,y);ctx.scale(run?.facing??1,1);
  if(run?.flash%5>=3)ctx.globalAlpha=.55;
  ctx.drawImage(canvas,0,edge*index,edge,edge,-size*.5,-size,size,size);
  ctx.restore();
}
