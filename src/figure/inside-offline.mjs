import {loadPicture,playPicture} from './inside-player.mjs';

const root=document.querySelector('[data-ip]');
const canvas=root.querySelector('canvas');
function decode(node){
  const source=node.textContent;
  const out=new Uint8Array(Math.floor(source.length*3/4));
  let count=0;
  for(let offset=0;offset<source.length;offset+=65536){
    const part=atob(source.slice(offset,offset+65536));
    for(let j=0;j<part.length;j++)out[count++]=part.charCodeAt(j);
  }
  node.remove();
  return out.subarray(0,count);
}
async function open(){
  const urls=[];
  try{
    const spec=JSON.parse(document.getElementById('picture').textContent);
    const media={};
    let sound=null;
    for(const node of document.querySelectorAll('script[data-slot]')){
      const {slot,type}=node.dataset;
      const bytes=decode(node);
      if(slot==='audio'){
        sound={pcm:new Int16Array(bytes.buffer,0,bytes.length/2),mouths:spec.mouths};
      }else{
        const url=URL.createObjectURL(new Blob([bytes],{type}));
        urls.push(url);
        for(const key of slot.split(' '))media[key]=url;
      }
    }
    const draw=await loadPicture(spec,canvas,media);
    playPicture(root,spec,draw,sound);
  }finally{for(const url of urls)URL.revokeObjectURL(url);}
}
open().catch(()=>{
  root.querySelector('[data-ip-state]').textContent='Unable to open';
  root.querySelector('[data-ip-problem]').textContent='Use a browser with WebGL 2 enabled and open the complete HTML file.';
});
