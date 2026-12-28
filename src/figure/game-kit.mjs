import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {streamLibraryZip} from '../library-zip.mjs';
import {actorGameContent} from './game-page.mjs';
import {movement,islands,targets,lane,edges,radius} from './game-motion.mjs';
import {readFigure} from './recipe.mjs';

const source=async file=>(await readFile(new URL(file,import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');
const hash=body=>"'sha256-"+createHash('sha256').update(body).digest('base64')+"'";
const escape=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

let player;
function compile(){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./game-bundle.mjs',import.meta.url),{execArgv:[]});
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

export async function actorPlayer(figure){
  const safe={...readFigure(figure),name:'Player'};
  player??=compile().catch(error=>{player=null;throw error;});
  const [script,base,css]=await Promise.all([player,source('style.css'),source('game.css')]);
  const style=base+css+`
    :root{color-scheme:dark;--ink:#f0f3ef;--accent:#ffbd61}
    body{font:16px system-ui;background:#111411;color:var(--ink);margin:0 14px}
    .ac h1{font-size:clamp(1.4rem,4vw,2rem);letter-spacing:-.025em}
    .ac h2{font-size:1.15rem}
    .ag .ag-body{margin-bottom:20px}
  `;
  const policy=`default-src 'none'; script-src ${hash(script)}; style-src ${hash(style)}; base-uri 'none'; form-action 'none'`;
  const body=actorGameContent({take:{data:safe},portable:true},escape);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Movement range</title><style>${style}</style></head>
<body>${body}<script type="module">${script}</script></body></html>`;
}

export function movementProfile(figure){
  const {motion,...data}=readFigure(figure);
  return {format:'gamebrain.movement.v1',model:'Player.glb',axis:'+Z',units:'metres',fps:24,
    startRunning:motion==='run',clips:movement(data),airborne:[.325,.655],
    course:{edges,islands,radius,targets,lane}};
}

export async function actorKit(figure,model){
  const files={
    'index.html':await actorPlayer(figure),
    'godot/Player.glb':model,
    'godot/movement.json':JSON.stringify(movementProfile(figure),null,2)+'\n'
  };
  for(const name of ['project.godot','Controller.gd','Range.gd','Range.tscn'])files['godot/'+name]=await source('kit/'+name);
  files['README.md']=await source('kit/README.md');
  return files;
}
export async function downloadActorKit(response,take,model,recheck){
  const documents=await actorKit(take.data,model);
  return streamLibraryZip(response,null,{filename:'GameBrain-movement.zip',documents,files:[],timestamp:take.created_at,recheck});
}
