import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {readMultipartForm} from '../multipart-form.mjs';

const limit=8192;
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const invalid=()=>new StudioError('Choose the unedited GameBrain reply file or paste its complete text.');
const mismatch=()=>new StudioError('This reply belongs to another copy. Open the original version to bring it back.',409);

// A public opaque match code, not proof of who watched or wrote anything.
// The source ids and account details never leave Studio in the reply form.
export const filmSource=(revision,video)=>hash(['film',revision,video.media.id,video.media.sha256,video.captions?.sha256??null]);

export async function readReturn(request){
  const form=await readMultipartForm(request,{fileLimit:limit,wrongForm:'Use the review copy form.',
    tooLarge:'A feedback file can be up to 8 KiB.',unreadable:'Choose a GameBrain reply file.'});
  if([...form.keys()].some(k=>k!=='file'&&k!=='text')||form.getAll('text').length>1||form.getAll('file').length>1)
    throw invalid();
  const text=form.get('text')??'',file=form.get('file');
  if(typeof text!=='string'||file!==null&&(!(file instanceof File)||file.size>limit))throw invalid();
  if(file?.size&&text.trim())throw new StudioError('Choose a file or paste a reply, one at a time.');
  if(!file?.size)return text;
  try{return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
  catch{throw invalid()}
}

export function locateReturn(text){
  const data=read(text);
  return {source:data.source,game:Object.hasOwn(data,'point')};
}

function read(text,source,fields){
  if(typeof text!=='string'||Buffer.byteLength(text)>limit)throw invalid();
  let data;
  try{data=JSON.parse(text)}catch{throw invalid()}
  if(!fields)fields=data&&typeof data==='object'&&Object.hasOwn(data,'point')?['point']:['ms','muted','captions'];
  const keys=['format','source','key','observation',...fields];
  if(!data||Array.isArray(data)||typeof data!=='object'||Object.keys(data).length!==keys.length||
    !keys.every(k=>Object.hasOwn(data,k))||data.format!=='gamebrain-feedback-1'||
    typeof data.key!=='string'||!/^[0-9a-f]{32}$/u.test(data.key))throw invalid();
  if(typeof data.source!=='string'||!/^[0-9a-f]{64}$/u.test(data.source))throw invalid();
  if(source!==undefined&&data.source!==source)throw mismatch();
  const note=data.observation;
  if(typeof note!=='string'||!note.trim()||!note.isWellFormed()||note.length>320||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(note))throw invalid();
  return {...data,observation:note.trim().replace(/\r\n?/gu,'\n')};
}

export const points={
  start:'Before the first move',move:'Trying a control',play:'During play',watch:'Watching a scene',
  skip:'After skipping',choice:'Making a choice',retry:'Trying again',ending:'At the ending'
};
export const gameSource=(revision,id,fingerprint)=>hash(['play',revision,id,fingerprint]);
export function gameReply(text,source){
  const data=read(text,source,['point']);
  if(typeof data.point!=='string'||!Object.hasOwn(points,data.point))throw invalid();
  return {data,playback:points[data.point],view:{source:'web'}};
}

export function filmReply(text,source,duration,captions){
  const data=read(text,source,['ms','muted','captions']);
  if(!Number.isSafeInteger(data.ms)||data.ms<0||data.ms>=duration||data.ms>=86400000)
    throw new StudioError('Mark a moment inside this cut.');
  if(typeof data.muted!=='boolean'||typeof data.captions!=='boolean'||data.captions&&(!captions||captions.burned))throw invalid();
  const playback=[data.muted?'Muted':'Sound on',captions?.burned?'Captions in picture':data.captions?'Captions on':'Captions off'].join(' · ');
  return {data,playback,view:{source:'preview',positionMs:String(data.ms)}};
}

// Generate the post id here. Reopening a returned file goes back to the
// same private note. The store refuses altered content against that id.
export function saveReturn(store,p,revision,{data,view,playback}){
  const hex=hash(['review return',data.source,data.key]);
  const id=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20,32)].join('-');
  return store.postBrief(p,{id,brief:'Offline feedback · Self-reported · '+playback+'\n“'+data.observation+'”'},
    {revisionId:revision,...view});
}
