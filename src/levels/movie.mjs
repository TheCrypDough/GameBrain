import {createHash} from 'node:crypto';
import {embed,mediaURL,portableMediaLimit,sendMovie} from '../portable-film.mjs';
import {StudioError} from '../studio-fields.mjs';
import {webBuildFingerprint} from '../web-build.mjs';

const player='gb-cinematics/player.js';
const loader='<script src="gb-cinematics/player.js"></script>';
const invalid=()=>new StudioError('This revision needs the ZIP. Use a landscape, level, challenge or character visit with its saved clips, up to 96 MiB in total.',409);

// The HTML marker is a menu hint for any game. Only a saved level, landscape, challenge or visit
// revision from the same project can supply the script and style policy.
export function canCarryLevel(store,project,build){
  const cut=build?.cinematic;
  return Boolean(cut?.kind==='level'&&cut.cues?.length&&
    build.files.every(f=>Number.isSafeInteger(f.bytes)&&f.bytes>0)&&
    build.files.reduce((sum,f)=>sum+f.bytes,0)<=portableMediaLimit&&
    (store.levels.original(project,cut.revisionId)||store.visits.original(project,cut.revisionId)||store.landscapes.original(project,cut.revisionId)||
      store.workflows?.ruleGames?.original(project,cut.revisionId)));
}

function mediaFiles(build){
  const files=new Map(build.files.map(file=>[file.path,file]));
  const clips=new Set(),required=new Set(['index.html',player]);
  for(const {file,sha256,scene} of build.cinematic.cues){
    if(!/^clip-([1-9]|1[0-2])\.(mp4|webm)$/u.test(file))throw invalid();
    const path='gb-cinematics/'+file;
    const video=files.get(path);
    if(!video||video.sha256!==sha256)throw invalid();
    required.add(path);
    clips.add(video);
    if(scene?.captions){
      const track=file.replace(/\.[^.]+$/u,'.vtt');
      if(scene.captions.file!==track)throw invalid();
      required.add('gb-cinematics/'+track);
    }
  }
  if(required.size!==build.files.length||[...required].some(path=>!files.has(path)))throw invalid();
  return clips;
}

async function read(webBuilds,build,path,limit){
  const file=build.files.find(f=>f.path===path&&f.bytes<=limit);
  if(!file)throw invalid();
  const chunks=[];
  for await(const chunk of webBuilds.archiveChunks(build,file))chunks.push(chunk);
  try{return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));}
  catch{throw invalid();}
}

// This runs inside the file. Reuse the same object URL for repeated events.
function embeddedClips(decode){
  const media=new Map();
  for(const el of document.querySelectorAll('script[data-media]')){
    const name=el.dataset.media.slice('gb-cinematics/'.length);
    media.set(name,decode(el,name.endsWith('.mp4')?'video/mp4':'video/webm'));
  }
  return name=>media.get(name);
}

function once(source,from,to){
  const parts=source.split(from);
  if(parts.length!==2)throw invalid();
  return parts[0]+to+parts[1];
}

// Preserve the saved player including its chosen return cue. Only change
// where it finds media and use the caption timings packaged for local play.
function localPlayer(source){
  if(/<\/script/iu.test(source))throw invalid();
  const local=once(source,"const local = location.protocol === 'file:';",'const local = true;');
  const script=once(local,'video.src = new URL(clip.file ?? clip, folder).href;',
    'video.src = localClip(clip.file ?? clip);');
  return `(function(localClip){\n${script}\n})((${embeddedClips.toString()})(${mediaURL.toString()}));`.replace(/\r\n?/gu,'\n');
}

function splitPage(original,html,code){
  if(original.files.length!==1||original.files[0].path!=='index.html')throw invalid();
  const [head,body,...other]=html.split(loader);
  if(other.length||!body?.startsWith('</head>'))throw invalid();
  const clean=head.replace(/<script type="application\/json" id="gb-cinematic-tracks">[^<]*<\/script>$/u,'');
  if(createHash('sha256').update(clean+body).digest('hex')!==original.files[0].sha256)throw invalid();
  const hash=createHash('sha256').update(code).digest('base64');
  const tight=once(head," 'self'; style-src ",` 'sha256-${hash}'; style-src `);
  return [once(tight,"; media-src 'self';","; media-src blob:;"),body];
}

export async function verifiedLevelMovie(store,project,build,webBuilds){
  if(!canCarryLevel(store,project,build))throw invalid();
  const original=store.revisionWebBuild(project,build.cinematic.revisionId).build;
  if(webBuildFingerprint(original)!==build.cinematic.fingerprint)throw invalid();
  const clips=mediaFiles(build);
  await webBuilds.verify(build);
  const code=localPlayer(await read(webBuilds,build,player,256*1024));
  const html=await read(webBuilds,build,'index.html',12*1024*1024);
  const [start,end]=splitPage(original,html,code);
  async function* page(){
    yield start;
    for(const clip of clips)yield* embed(clip,webBuilds.archiveChunks(build,clip));
    yield `<script>${code}</script>${end}`;
  }
  return {clips,html,page};
}

export async function downloadLevelMovie(response,store,project,build,webBuilds,check){
  const {page}=await verifiedLevelMovie(store,project,build,webBuilds);
  check();
  return sendMovie(response,build,page());
}
