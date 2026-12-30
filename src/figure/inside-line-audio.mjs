import {StudioError} from '../studio-fields.mjs';
import {loadVoice} from './stage-audio.mjs';
import {readLines,spokenPart,cueNames} from './inside-voice.mjs';

function recording(store,p,version,line){
  const take=store.filmStage.voice(p,version);
  store.content.verifyVoiceLine(p,take,line);
}

// Used at dispatch and again when committing. The project may have
// unpinned a version while the renderer was reading another asset.
export function verifyLines(store,p,settings,raw){
  let pins;
  try{pins=readLines(settings,raw);}catch(e){throw new StudioError(e.message);}
  for(const {version,line} of Object.values(pins??{}))recording(store,p,version,line);
  return pins;
}

async function decode(store,p,files,version,line){
  recording(store,p,version,line);
  const bytes=await loadVoice(store.filmStage,p,files,version);
  const timing=store.filmStage.articulation(p,version);
  const pcm=new Int16Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
  try{return spokenPart(pcm,timing);}catch(e){throw new StudioError(e.message);}
}

export async function packLines(store,p,files,pins,spec,media,check){
  if(!pins)return;
  spec.speaking={};
  for(const [key,{version,line}] of Object.entries(pins)){
    const {pcm,mouths}=await decode(store,p,files,version,line);
    check();
    spec.speaking[key]=mouths;
    media.put(['say-'+key],'audio/pcm',Buffer.from(pcm.buffer,pcm.byteOffset,pcm.byteLength));
  }
}

// Preview the identical mix the player will receive. Keep the script out
// of query strings and never return the underlying job or script text.
export async function previewLine({store,libraryFiles,check,request,response,formData},p){
  const {version,line,key}=await formData(request,8192,['version','line','key']);
  if(!Object.hasOwn(cueNames,key)||typeof line!=='string'||!line.trim()||line.length>420||/\p{Cc}/u.test(line))
    throw new StudioError('Write this line before choosing a recording.');
  check();
  const {pcm,mouths}=await decode(store,p,libraryFiles,version,line);
  check();
  response.setHeader('Content-Type','application/octet-stream');
  response.setHeader('Cache-Control','private, no-store');
  response.setHeader('Content-Disposition','attachment; filename="reading.pcm"');
  // Two bytes per frame, independent of any source identifiers.
  response.setHeader('X-GameBrain-Poses',Buffer.from(mouths.flat()).toString('base64'));
  response.end(Buffer.from(pcm.buffer,pcm.byteOffset,pcm.byteLength));
}
