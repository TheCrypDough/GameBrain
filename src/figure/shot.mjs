import {timing} from './recipe.mjs';

export const formats={wide:['Widescreen · 16:9',1280,720],tall:['Vertical · 9:16',720,1280]};
export const scenes={
  day:['Daylight','#dbe5d7','#9bb6b3','#68878a'],
  night:['Dusk','#1e263d','#505b87','#bc7b78'],
  dawn:['Sunrise','#efa577','#ffd594','#c47f56'],
  paper:['Paper','#faf3df','#faf3df','#faf3df'],
  key:['Green screen','#00ff00','#00ff00','#00ff00']
};
export const eases={soft:'Ease in & out',linear:'Constant speed'};
export const firstShot={frame:'wide',background:'day',ease:'soft',repeats:1,
  start:{yaw:36,pitch:3,zoom:95,shift:0,rise:0},end:{yaw:-12,pitch:6,zoom:132,shift:0,rise:5}};
const same=(o,model)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===Object.keys(model).length&&
  Object.keys(model).every(key=>Object.hasOwn(o,key));
const whole=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
export function readShot(input){
  const valid=(key,options)=>typeof input[key]==='string'&&Object.hasOwn(options,input[key]);
  if(!same(input,firstShot)||!valid('frame',formats)||!valid('background',scenes)||!valid('ease',eases)||
    !whole(input.repeats,1,3))throw new Error('Check the shot framing and repeat count.');
  function point(p){
    if(!same(p,firstShot.start)||!whole(p.yaw,-180,180)||!whole(p.pitch,-16,32)||!whole(p.zoom,65,300)||!whole(p.shift,-35,35)||!whole(p.rise,-35,35)){
      throw new Error('Check the start and end cameras.');
    }
    return {yaw:p.yaw,pitch:p.pitch,zoom:p.zoom,shift:p.shift,rise:p.rise};
  }
  return {frame:input.frame,background:input.background,ease:input.ease,repeats:input.repeats,
    start:point(input.start),end:point(input.end)};
}
export function shotTime(figure,shot){
  const loop=timing(figure).frames;
  const [,width,height]=formats[shot.frame];
  return {width,height,loop,frames:loop*shot.repeats,fps:24};
}
export function framing(shot,n,clock){
  const r=n/(clock.frames-1);
  const t=shot.ease==='soft'?r*r*(3-2*r):r;
  const mix=key=>shot.start[key]+t*(shot.end[key]-shot.start[key]);
  return {time:(n%clock.loop)/clock.fps,yaw:mix('yaw'),pitch:mix('pitch'),zoom:mix('zoom')/100,
    shift:mix('shift')/100,rise:mix('rise')/100,guides:false};
}
