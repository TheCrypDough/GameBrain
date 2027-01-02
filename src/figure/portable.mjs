import {installCinematics} from '../cinematic-player.mjs';
import {levelFootage} from '../levels/events.mjs';
import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const source=async file=>(await readFile(new URL(file,import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');
const hash=body=>"'sha256-"+createHash('sha256').update(body).digest('base64')+"'";
const escape=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

// Hash the same literal stylesheet the packaged cinematic player places
// inside its dialog. A Level Studio export can play its own packaged
// assets. The original download and reviewed build remain byte-identical.
function controlsStyle(){
  const block=/<style>([^<]+)<\/style>/u.exec(installCinematics.toString());
  if(!block)throw new Error('Check the cinematic player stylesheet.');
  return hash(block[1].replace(/\r\n?/gu,'\n'));
}

const players=new Map();
function compile(game){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./game-bundle.mjs',import.meta.url),{execArgv:[],workerData:{game}});
    const timer=setTimeout(()=>void worker.terminate(),45000);
    let code;
    worker.once('message',value=>{code=value;});
    worker.once('error',reject);
    worker.once('exit',status=>{
      clearTimeout(timer);
      if(status||!code)reject(new Error('Could not create the local player.'));
      else resolve(code);
    });
  });
}

export function playerScript(game){
  if(!players.has(game)){
    players.set(game,compile(game).catch(error=>{players.delete(game);throw error;}));
  }
  return players.get(game);
}

// Only known Studio surfaces can provide this template and player.
export async function standalone(game,content,level=null,opening=null){
  return (await standalonePage(game,content,level,opening)).html;
}

export async function standalonePage(game,content,level=null,opening=null){
  if(!['cel','timing','challenge','multiplane','landscape','movement','encounter','quest','levels','stealth','shooter','life','voxel'].includes(game))throw new Error('Choose a game.');
  const encounter=game==='encounter';
  const [player,base,css,extra]=await Promise.all([playerScript(game),game==='timing'?source('../rule-lab/style.css'):['cel','multiplane','challenge'].includes(game)?'':source('style.css'),
    game==='cel'?source('../cels/offline.css'):game==='timing'?source('../exposure/style.css'):game==='challenge'?source('../rule-lab/play.css'):game==='multiplane'?source('../multiplane/play.css'):game==='landscape'?source('../landscape/trip.css'):source(['quest','levels','stealth','shooter','life','voxel'].includes(game)?'../levels/style.css':encounter?'../encounter/encounter.css':'game.css'),
    game==='quest'?source('../quest/style.css'):game==='voxel'?source('../voxel/style.css'):game==='life'?source('../life/style.css'):game==='shooter'?source('../range/style.css'):'']);
  const script=(opening?.begin??'')+player;
  const style=base+css+extra+(opening?.style??'')+`
    :root{color-scheme:dark;--ink:#f0f3ef;--accent:#ffbd61}
    body{font:16px system-ui;background:#111411;color:var(--ink);margin:0 14px}
    .ac h1{font-size:clamp(1.4rem,4vw,2rem);letter-spacing:-.025em}
    .ac h2{font-size:1.15rem}
    .ag .ag-body{margin-bottom:20px}
    .ec {max-width:940px}
    .ec .ec-body{display:block}
    .ec .ec-playtest{position:static;margin-top:14px}
  `;
  const movies=levelFootage(level);
  const policy=`default-src 'none'; script-src ${hash(script)}${movies?" 'self'":''}; style-src ${hash(style)}${movies?" "+controlsStyle()+"; media-src 'self'":''}${opening?'; img-src data:':''}; base-uri 'none'; form-action 'none'`;
  const entry=movies?`<meta name="gamebrain-level-v1" content="${level}">`:'';
  const surface=content(escape);
  const body=opening?opening.menu+'<div id="op-level" hidden>'+opening.back+surface+'</div>':surface;
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">${entry}
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${opening?escape(opening.title):game==='cel'?'Drawn animation · GameBrain':game==='timing'?'Motion · GameBrain':game==='challenge'?'Rule lab challenge':game==='multiplane'?'Playable scene':game==='landscape'?'Field trip':game==='quest'?'Branching quest':game==='life'?'Household':game==='shooter'?'Beacon run':game==='stealth'?'Night watch':game==='levels'?'Crossing':encounter?'Encounter':'Movement range'}</title><style>${style}</style></head>
<body>${body}<script type="module">${script}</script></body></html>`;
  return {html,policy};
}
