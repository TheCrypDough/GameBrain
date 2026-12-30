import {recall,visitLevel} from './branch-rules.mjs';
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
  if(!film)node.remove();
  return out.subarray(0,count);
}
const data=JSON.parse(document.getElementById('picture').textContent);
const film=Array.isArray(data.scenes);
const scenes=film?data.scenes:[data];
const el=k=>root.querySelector('[data-ip-'+k+']');
const trail=[];
let current=0,side,next,player,loading=false,quiet=false;
let unlocked;
function readyAudio(index){
  if(!window.AudioContext||!(scenes[index].mouths||scenes[index].speaking))return;
  if(!unlocked)unlocked=new AudioContext();
  if(unlocked.state==='suspended')void unlocked.resume();
}
function decision(choice){
  if(!film)return;
  side=choice;
  next=side?data.targets[current][side==='left'?0:1]:-1;
  el('next').hidden=next<0;
  el('end').hidden=!side||next>=0;
  el('route').textContent=trail.map(({scene,choice})=>scenes[scene].settings[choice].label)
    .concat(scenes[current].settings.name).join(' → ');
}
async function open(index,action){
  if(loading)return;
  loading=true;
  const urls=[];
  const watching=new AbortController();
  let interrupted=document.hidden;
  const stop=()=>{interrupted=true;};
  // There is no active player to hear a pause between the old scene
  // closing and asynchronous picture, model and sound setup finishing.
  for(const event of ['blur','pagehide'])window.addEventListener(event,stop,{signal:watching.signal});
  document.addEventListener('visibilitychange',stop,{signal:watching.signal});
  try{
    player?.close();player=null;
    current=index;
    const original=scenes[index];
    const spec={...original,settings:recall(original.settings,data.compiled?.[index],trail)};
    if(film){
      if(action)readyAudio(index);
      el('previous').hidden=el('first').hidden=!trail.length;
      el('mute').hidden=true;
      el('problem').textContent='';
      root.dataset.ipMode='loading';
      el('state').textContent='Opening scene…';
      el('clock').textContent='';
      el('turn').hidden=el('result').hidden=el('skip').hidden=el('back').hidden=true;
      root.inert=true;
      decision(null);
    }
    const media={},lines={};
    let sound=null;
    for(const node of document.querySelectorAll('script[data-slot]')){
      if(Number(node.dataset.reel??0)!==index)continue;
      const {slot,type}=node.dataset;
      const bytes=decode(node);
      if(slot==='audio'){
        sound={pcm:new Int16Array(bytes.buffer,0,bytes.length/2),mouths:spec.mouths};
      }else if(slot.startsWith('say-')){
        const key=slot.slice(4);
        lines[key]={pcm:new Int16Array(bytes.buffer,0,bytes.length/2),mouths:spec.speaking[key]};
      }else{
        const url=URL.createObjectURL(new Blob([bytes],{type}));
        urls.push(url);
        for(const key of slot.split(' '))media[key]=url;
      }
    }
    const draw=await loadPicture(spec,canvas,media);
    player=playPicture(root,spec,draw,sound,film?{
      lines,decided:decision,quiet,changed:value=>quiet=value,context:unlocked
    }:{lines});
    if(film){
      root.inert=false;
      if(action&&!interrupted&&!document.hidden)el(action).click();
      else if(index&&!interrupted)el('play').focus({preventScroll:true});
    }
  }catch{
    el('state').textContent='Unable to open';
    el('problem').textContent='Use a browser with WebGL 2 enabled and open the complete HTML file.';
    for(const id of ['play','skip','back','restart'])el(id).disabled=true;
    root.inert=false;
  }finally{
    watching.abort();loading=false;
    for(const url of urls)URL.revokeObjectURL(url);
  }
}
if(film){
  el('next').onclick=()=>{
    if(loading||next<0||!side)return;
    trail.push({scene:current,choice:side,visit:visitLevel(player?.observation())});
    open(next,'play');
  };
  el('previous').onclick=()=>{
    if(!loading&&trail.length)open(trail.pop().scene,'skip');
  };
  el('first').onclick=()=>{
    if(loading)return;
    trail.length=0;
    open(0,'play');
  };
}
open(0);
