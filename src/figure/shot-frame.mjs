import {viewer} from './viewer.mjs';
import {framing,shotTime,scenes} from './shot.mjs';

// The preview and the local printer share camera interpolation, animation,
// light and backdrop. No project URLs, remote images or speech enter here.
export function setup({figure,shot:initial},canvas=document.createElement('canvas'),scale=1){
  const layer=document.createElement('canvas');
  const context=canvas.getContext('2d',{alpha:false});
  const actor=viewer(layer);
  actor.build(figure);
  function picture(n,shot=initial){
    const clock=shotTime(figure,shot);
    const w=Math.round(clock.width*scale),h=Math.round(clock.height*scale);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const [,a,b,c]=scenes[shot.background];
    const gradient=context.createLinearGradient(0,0,0,h);
    gradient.addColorStop(0,a);gradient.addColorStop(.59,b);gradient.addColorStop(1,c);
    context.fillStyle=gradient;context.fillRect(0,0,w,h);
    actor.draw(figure,framing(shot,n,clock),{w,h},shot.background==='key');
    context.drawImage(layer,0,0);
    return canvas;
  }
  picture.close=actor.close;
  return picture;
}
