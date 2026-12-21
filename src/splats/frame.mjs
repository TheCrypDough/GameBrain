import { viewer } from './renderer.mjs';

export function setup(plan){
  const chars=atob(plan.data);
  const byte=new Uint8Array(chars.length);
  for(let i=0;i<byte.length;i++)byte[i]=chars.charCodeAt(i);
  const canvas=document.createElement('canvas');
  canvas.width=1280;canvas.height=720;
  const camera=viewer(canvas,plan.version);
  camera.use(new Float32Array(byte.buffer));
  return i=>{
    camera.draw(plan.images[i]);
    return canvas;
  };
}
