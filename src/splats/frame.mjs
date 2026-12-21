import { viewer } from './renderer.mjs';

function numbers(data){
  if(Uint8Array.fromBase64)return new Float32Array(Uint8Array.fromBase64(data).buffer);
  const chars=atob(data);
  const byte=new Uint8Array(chars.length);
  for(let i=0;i<byte.length;i++)byte[i]=chars.charCodeAt(i);
  return new Float32Array(byte.buffer);
}

export function setup(plan){
  const canvas=document.createElement('canvas');
  canvas.width=1280;canvas.height=720;
  const camera=viewer(canvas,plan.version);
  camera.use(numbers(plan.data),plan.light?{...plan.light,values:numbers(plan.light.values)}:null);
  return i=>{
    camera.draw(plan.images[i]);
    return canvas;
  };
}
