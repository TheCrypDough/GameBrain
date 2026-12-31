import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {embed,mediaURL,portableMediaLimit,sendMovie} from '../portable-film.mjs';
import {readFile} from 'node:fs/promises';
import {filmBody,choiceStyle} from './choice-body.mjs';
import {choiceCode} from './choice-install.mjs';
import {playerStyle,playDetail} from '../bloodshot/detail-player.mjs';

const source=async file=>(await readFile(new URL(file,import.meta.url),'utf8')).replaceAll('\r\n','\n');

// Keep all private project metadata out. A game needs a timebase, positions,
// audience lines and the event bindings for the three delivered files.
export function publicChoice(decision,events){
  const clips=events.map(({event,file,captions})=>({event,file,...(captions&&{captions})}));
  return {version:1,...decision,opening:clips[0],found:clips[1],missed:clips[2]};
}

function movieCode(card,css,inline=false){
  return choiceCode(card,filmBody,css,playDetail,inline?mediaURL:null);
}

function screenStyle(){
  return (playerStyle+'\n'+choiceStyle).replaceAll('\r\n','\n');
}

export async function sendChoice(response,{decision,events,assets,chunks},check){
  const files=[...new Set(events.map(row=>row.file))];
  if(files.some(file=>!/^clip-\d+\.(?:mp4|webm)$/u.test(file)||!assets.has(file))||
    files.reduce((total,name)=>total+assets.get(name).bytes,0)>portableMediaLimit)
    throw new StudioError('Download the browser ZIP for movies with more than 96 MiB of clips.',409);
  const hash=text=>createHash('sha256').update(text).digest('base64');
  const code=movieCode(publicChoice(decision,events),'',true)+await source('./web/movie.js');
  const css=screenStyle()+'\n'+await source('./web/movie.css');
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
  documents['GameBrainFilm/choice.js']=movieCode(card,screenStyle());
  documents['scenes.html']=documents['index.html'];
  documents['index.html']=await source('./web/movie.html');
  documents['movie.js']=await source('./web/movie.js');
  documents['movie.css']=await source('./web/movie.css');
  documents['README.md']=await source('./web/choice.md')+'\n\n'+documents['README.md'];
}
