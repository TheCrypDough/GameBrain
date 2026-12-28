import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {StudioError} from './studio-fields.mjs';
import {readFilmDocument} from './playable-film-teaser.mjs';

// The browser holds base64 markup plus decoded media while opening the file.
// Larger productions keep the normal ZIP and stream each clip from disk.
export const portableMediaLimit=96*1024*1024;
const unsupported=()=>new StudioError('Use the playable film ZIP for this revision.',409);
const tag='<script src="player.js" defer></script>';
const hash=text=>createHash('sha256').update(text).digest('base64');
const normalize=text=>text.replace(/\r\n?/gu,'\n');

export function canCarryMovie(build){
  return Boolean(build?.playableFilm&&Array.isArray(build.files)&&build.files.length>2&&
    build.files.every(file=>Number.isSafeInteger(file?.bytes)&&file.bytes>0)&&
    build.files.reduce((total,file)=>total+file.bytes,0)<=portableMediaLimit);
}

// Serialized into a downloaded page. Decode in bounded batches on phones.
export function mediaURL(element,type){
  const text=element.textContent,parts=[];
  for(let i=0;i<text.length;i+=65536){
    const bytes=atob(text.slice(i,i+65536));
    const part=new Uint8Array(bytes.length);
    for(let j=0;j<bytes.length;j++)part[j]=bytes.charCodeAt(j);
    parts.push(part);
  }
  const url=URL.createObjectURL(new Blob(parts,{type}));
  element.remove();
  return url;
}

// This function runs inside the downloaded file. A clip used by multiple
// scenes becomes one object URL. No server, external player or file picker.
function attachMedia(mediaURL){
  const graph=document.getElementById('film');
  const film=JSON.parse(graph.textContent);
  const urls=new Map();
  for(const element of document.querySelectorAll('script[data-media]')){
    const path=element.dataset.media;
    urls.set(path,mediaURL(element,path.endsWith('.vtt')?'text/vtt':'video/mp4'));
  }
  for(const scene of film.scenes){
    scene.clip=urls.get(scene.clip);
    if(scene.captions)scene.captions.path=urls.get(scene.captions.path);
  }
  graph.textContent=JSON.stringify(film);
}

export async function* embed(file,chunks){
  yield `<script type="application/octet-stream" data-media="${file.path}">`;
  let tail=Buffer.alloc(0);
  for await(const bytes of chunks){
    const part=tail.length?Buffer.concat([tail,bytes]):bytes;
    const aligned=part.length-part.length%3;
    if(aligned)yield part.toString('base64',0,aligned);
    tail=part.subarray(aligned);
  }
  if(tail.length)yield tail.toString('base64');
  yield '</script>';
}

function filmMedia(film,build){
  const assets=new Set();
  for(const scene of film.scenes){
    if(!/^media\/[0-9a-f-]{36}\.mp4$/u.test(scene?.clip))throw unsupported();
    assets.add(scene.clip);
    if(scene.captions){
      if(!/^media\/[a-f0-9]{64}\.vtt$/u.test(scene.captions.path))throw unsupported();
      assets.add(scene.captions.path);
    }
  }
  const media=build.files.filter(file=>assets.has(file.path));
  if(!media.length||new Set(media.map(f=>f.path)).size!==assets.size||build.files.length!==assets.size+2)throw unsupported();
  return media;
}

// Preserve the original markup, decision graph, player script and checked
// clip bytes. A later player release must never replace a saved decision.
export async function downloadMovie(response,build,webBuilds,check){
  if(!canCarryMovie(build))throw unsupported();
  const script=build.files.find(file=>file.path==='player.js'&&file.bytes<=256*1024);
  if(!script)throw unsupported();
  await webBuilds.verify(build);
  const {film,serialize}=await readFilmDocument(build,webBuilds);
  const media=filmMedia(film,build);
  const chunks=[];
  for await(const chunk of webBuilds.archiveChunks(build,script))chunks.push(chunk);
  const source=normalize(Buffer.concat(chunks).toString('utf8'));
  const html=normalize(serialize().toString('utf8'));
  const style=html.match(/<style>([^]*?)<\/style>/u)?.[1];
  if(!style||!html.includes('<head>')||html.split(tag).length!==2||/<\/script/iu.test(source))throw unsupported();
  const [start,end]=html.split(tag);
  const code=normalize(`(${attachMedia.toString()})(${mediaURL.toString()});\n${source}`);
  const policy=`default-src 'none'; media-src blob:; style-src 'sha256-${hash(style)}'; script-src 'sha256-${hash(code)}'; base-uri 'none'; form-action 'none'`;
  async function* page(){
    yield start.replace('<head>',`<head><meta http-equiv="Content-Security-Policy" content="${policy}">`);
    for(const file of media)yield* embed(file,webBuilds.archiveChunks(build,file));
    yield `<script>${code}</script>${end}`;
  }
  check();
  return sendMovie(response,build,page());
}

export async function sendMovie(response,build,chunks){
  response.setHeader('Content-Type','application/octet-stream');
  response.setHeader('Content-Disposition',`attachment; filename="gamebrain-playable-film-${build.id}.html"`);
  response.setHeader('Content-Security-Policy',"sandbox; default-src 'none'");
  response.setHeader('X-Content-Type-Options','nosniff');
  await pipeline(Readable.from(chunks),response);
}
