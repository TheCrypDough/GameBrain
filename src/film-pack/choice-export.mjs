import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {embed,mediaURL,portableMediaLimit,sendMovie} from '../portable-film.mjs';
import {readFile} from 'node:fs/promises';
import {filmBody} from './choice-body.mjs';
import {playChoice,screenChoice} from './choice-player.mjs';
import {playerStyle,playDetail} from '../bloodshot/detail-player.mjs';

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
  for(const key of ['opening','found','missed'])data[key].url=decode?media.get(data[key].file):new URL(data[key].file,folder).href;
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
  const sample=Math.max(0,data.points.findIndex((point,i)=>point&&i>=data.points.length/3));
  window.GameBrainChoice=Object.freeze({play,prompt:data.copy.prompt,poster:data.opening.url+'#t='+sample/data.fps,get active(){return !!current}});
}

const source=async file=>(await readFile(new URL(file,import.meta.url),'utf8')).replaceAll('\r\n','\n');
const literal=value=>JSON.stringify(value).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');

// Keep all private project metadata out. A game needs a timebase, positions,
// audience lines and the event bindings for the three delivered files.
export function publicChoice(decision,events){
  const clips=events.map(({event,file,captions})=>({event,file,...(captions&&{captions})}));
  return {version:1,...decision,opening:clips[0],found:clips[1],missed:clips[2]};
}

function movieCode(card,css,inline=false){
  const args=[literal(card),literal(filmBody),literal(css),screenChoice.toString(),playChoice.toString(),playDetail.toString()];
  if(inline)args.push(mediaURL.toString());
  return ('('+installChoice.toString()+')(document.currentScript,'+args.join(',')+');\n').replaceAll('\r\n','\n');
}

async function screenStyle(){
  return (playerStyle+'\n'+(await source('./choice.css')).split('.gbc-edit{')[0]).replaceAll('\r\n','\n');
}

export async function sendChoice(response,{decision,events,assets,chunks},check){
  const files=[...new Set(events.map(row=>row.file))];
  if(files.some(file=>!/^clip-\d+\.(?:mp4|webm)$/u.test(file)||!assets.has(file))||
    files.reduce((total,name)=>total+assets.get(name).bytes,0)>portableMediaLimit)
    throw new StudioError('Download the browser ZIP for movies with more than 96 MiB of clips.',409);
  const hash=text=>createHash('sha256').update(text).digest('base64');
  const code=movieCode(publicChoice(decision,events),'',true)+await source('./web/movie.js');
  const css=await screenStyle()+'\n'+await source('./web/movie.css');
  const policy=`default-src 'none'; media-src blob:; style-src 'sha256-${hash(css)}'; script-src 'sha256-${hash(code)}'; base-uri 'none'; form-action 'none'`;
  const html=await source('./web/movie.html');
  const main=html.slice(html.indexOf('<body>'),html.indexOf('<footer>'));
  if(!main.includes('<main>')||/<\/script/iu.test(code))throw new StudioError('Check the offline movie player.',409);
  async function* output(){
    yield `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<title>A playable film · GameBrain</title><style>${css}</style></head>${main}`;
    for(const path of files){
      check();
      yield* embed({path},chunks(assets.get(path)));
    }
    check();
    yield `<script>${code}</script></body></html>`;
  }
  check();
  return sendMovie(response,{id:'choice'},output());
}

export async function addMovie(documents,decision,events){
  const card=publicChoice(decision,events);
  documents['GameBrainFilm/choice.json']=JSON.stringify(card,null,2)+'\n';
  documents['GameBrainFilm/choice.js']=movieCode(card,await screenStyle());
  documents['scenes.html']=documents['index.html'];
  documents['index.html']=await source('./web/movie.html');
  documents['movie.js']=await source('./web/movie.js');
  documents['movie.css']=await source('./web/movie.css');
  documents['README.md']=await source('./web/choice.md')+'\n\n'+documents['README.md'];
}
