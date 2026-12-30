import {createHash} from 'node:crypto';
import {required,StudioError} from '../studio-fields.mjs';
import {loadVoice} from '../figure/stage-audio.mjs';
import {voiceWave,hz,maxTime} from '../sound-edit/mix.mjs';

function sample(text){
  if(typeof text!=='string'||!/^(0|[1-9]\d{0,6})$/u.test(text))throw new StudioError('Select a valid part of this voice.');
  return Number(text);
}

export async function projectVoice(p,action,{store,libraryFiles,request,response,formData,check,reply}){
  if(!libraryFiles)throw new StudioError('Connect the project Library to use an existing voice.',409);
  response.setHeader('Cache-Control','private, no-store');
  if(request.method==='GET'&&action==='list'){
    return reply(response,{rows:store.filmStage.voices(p)});
  }
  const keep=action==='keep';
  if(request.method!=='POST'||!keep&&action!=='review')throw new StudioError('Open the voice booth.',405);
  const fields=await formData(request,8192,keep?['version','line','start','end','digest','title']:['version','line']);
  const {version}=fields;
  const line=required(fields.line,'Dialogue',420);
  if(/\p{Cc}/u.test(line)||!line.isWellFormed())throw new StudioError('Check the words in this reply.');
  const validate=()=>{
    check();
    const take=store.filmStage.voice(p,version);
    store.content.verifyVoiceLine(p,take,line);
    return take;
  };
  validate();
  const bytes=await loadVoice(store.filmStage,p,libraryFiles,version);
  const take=validate();
  if(bytes.length<hz/5)throw new StudioError('Use a recording at least a tenth of a second long.');
  // Preview and save read the same immutable pin. The digest also detects
  // a change in the decoder output in between. Never accept replacement PCM.
  const digest=createHash('sha256').update(bytes).digest('hex');
  if(!keep){
    const timing=store.content.voiceTiming(p,take);
    if(timing)response.setHeader('X-GameBrain-Mouth',timing.offset+'.'+timing.marks);
    response.setHeader('X-GameBrain-Recording',digest);
    response.setHeader('Content-Type','application/octet-stream');
    response.setHeader('Content-Disposition','attachment; filename="reading.pcm"');
    return response.end(bytes);
  }
  if(fields.digest!==digest)throw new StudioError('Reopen this voice and check the selection again.',409);
  const title=required(fields.title,'Take name',100);
  const start=sample(fields.start),end=sample(fields.end),count=bytes.length/2;
  if(end>count||start%480||(end<count&&end%480)||end-start<hz/10||end-start>hz*maxTime)
    throw new StudioError('Select from 0.10 to 30 seconds inside this recording.');
  const pcm=new Int16Array(bytes.buffer.slice(bytes.byteOffset+start*2,bytes.byteOffset+end*2));
  const files=[{filename:'sound-edit.wav',bytes:Buffer.from(voiceWave(pcm))}];
  const [saved]=await libraryFiles.retainGeneratedSet(files,([file])=>[
    store.library.voiceExcerpts.save(p,{title,take:validate(),start,end},file)
  ]);
  await libraryFiles.verify(store.library.version(saved.assetId,saved.versionId));
  check();
  return reply(response,saved);
}
