import {playChoice,screenChoice} from './choice-player.mjs';

function installChoice(script,data,body,style,open,player,detail,decode){
  const folder=new URL('.',script.src||location.href);
  const media=new Map();
  if(decode)for(const el of document.querySelectorAll('script[data-media]')){
    const path=el.dataset.media;
    media.set(path,decode(el,path.endsWith('.webm')?'video/webm':'video/mp4'));
  }
  const css=document.createElement('style');
  css.textContent=style;
  if(style)document.head.append(css);
  for(const key of ['opening','found','missed']){
    const clip=data[key];
    if(clip.file)clip.url=decode?media.get(clip.file):new URL(clip.file,folder).href;
  }
  let current;
  function play(){
    if(current)return current;
    const dialog=document.createElement('dialog');
    dialog.className='gbc-screen';
    dialog.setAttribute('aria-label','Playable movie');
    dialog.innerHTML=body;
    document.body.append(dialog);
    current=open(dialog,data,player,detail).finally(()=>{
      dialog.remove();
      current=null;
    });
    return current;
  }
  const sample=Math.max(0,data.hits?data.hits.findIndex(Boolean):data.points.findIndex((point,i)=>point&&i>=data.points.length/3));
  const outcomes=Object.freeze({found:data.copy.found,missed:data.copy.missed});
  window.GameBrainChoice=Object.freeze({play,prompt:data.copy.prompt,outcomes,poster:data.opening.url+'#t='+sample/data.fps,get active(){return !!current}});
}

const literal=value=>JSON.stringify(value).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');

// The one-script browser entry travels with its audience-safe manifest.
// Both player types share the film dialog, ending clips and return contract.
export function choiceCode(card,body,style,detail,decode){
  const args=[literal(card),literal(body),literal(style),screenChoice.toString(),playChoice.toString(),detail.toString()];
  if(decode)args.push(decode.toString());
  return ('('+installChoice.toString()+')(document.currentScript,'+args.join(',')+');\n').replaceAll('\r\n','\n');
}
