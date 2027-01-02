import {execFile} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {pipeline} from 'node:stream/promises';
import {mkdir,mkdtemp,rm,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {inspectMedia} from '../inspect-media.mjs';
import {multipart,readUpload} from '../media-upload.mjs';
import {required,StudioError} from '../studio-fields.mjs';
import {takeLink} from '../register/from-pin.mjs';
import {reviewLinks} from './review-moment.mjs';

const execute=promisify(execFile);
const profile={
  name:'printed shot',formats:{'.mp4':true},fields:new Set(['title','clock','digest']),
  selection:'Choose one finished MP4 in the print editor.',size:'Use a shorter shot, up to 64 MiB.'
};
const captioned={...profile,name:'captioned shot',selection:'Choose one finished MP4 in Titles and captions.',size:'Use a shorter preview, up to 96 MiB.'};
const replayClip={...profile,name:'replay clip',formats:{'.mp4':true,'.webm':true},
  selection:'Choose the finished replay in Studio.'};
const firstPass={...replayClip,name:'first pass',selection:'Choose one video from your first pass.'};
const invalid=()=>new StudioError('Check the finished MP4 and its timing. Make the shot again before retrying.');
const changed=()=>new StudioError('The copy differs from the finished MP4. Make the shot again before retrying.',409);

// A local movie can have a voice or effect during only part of the
// picture. Keep that interval intact. A print still uses its full mix.
function fitsAudio(a,seconds,titles){
  if(a.codec!=='aac'||!(a.channels>=1&&a.channels<=8)||!(a.durationSeconds>0))return false;
  if(!titles)return Math.abs(a.durationSeconds-seconds)<=.1;
  const end=a.startSeconds+a.durationSeconds;
  return Number.isFinite(a.startSeconds)&&a.startSeconds>=-.1&&end>0&&end<=seconds+.1;
}

// Treat the browser render as uploaded footage. A matching digest checks
// the copy. It cannot establish provenance or grant permission to share.
async function inspect(path,input,signal,upload=profile){
  const titles=upload===captioned,replay=upload===replayClip,first=upload===firstPass;
  const webm=(replay||first)&&path.endsWith('.webm');
  const format=webm?'matroska,webm':'mov',long=titles||replay||first;
  const reject=first?()=>new StudioError('Check the silent video and frame range from your first pass.'):
    replay?()=>new StudioError('Use the finished silent replay at 24 fps.'):invalid;
  const clock=/^(24|25|30|48|50|60)\/([1-9]\d{0,3})\/(0|[1-9]\d{0,3})$/u.exec(input.clock);
  if(!clock||!/^[a-f0-9]{64}$/u.test(input.digest))throw reject();
  const [,fps,frames,reference]=clock.map(Number);
  if(reference>=frames||frames>(long?30:6)*fps||!long&&(![24,30].includes(fps)||frames<2)||
    replay&&(fps!==24||frames<3)||first&&frames<3)throw reject();
  if((await stat(path)).size>(titles?96:64)*1024*1024)throw new StudioError(upload.size,413);
  try{
    const {streams,durationSeconds}=await inspectMedia(path,{formatWhitelist:format,signal});
    const v=streams.find(s=>s.type==='video'),a=streams.find(s=>s.type==='audio');
    if(!v||streams.length!==(a?2:1)||v.frameRate!==fps+'/1'||v.rotation||v.startSeconds!==0||
      (replay||first)&&(a||Math.abs(durationSeconds-frames/fps)>.01)||
      replay&&(v.width!==960||v.height!==540)||first&&(v.width>1280||v.height>1280)||
      (webm?!['vp8','vp9'].includes(v.codec):v.codec!=='h264'||v.frameCount!==frames||
        !v.durationSeconds||Math.abs(v.durationSeconds-frames/fps)>.002)||
      !(v.width>0&&v.height>0&&v.width<=4096&&v.height<=4096&&v.width*v.height<=4096*2160)||
      !durationSeconds||Math.abs(durationSeconds-frames/fps)>.1||
      a&&!fitsAudio(a,frames/fps,titles))
      throw invalid();
    const {stdout}=await execute(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',
      ['-nostdin','-v','error','-xerror','-abort_on','empty_output','-protocol_whitelist','file',
        '-format_whitelist',format,'-max_pixels','9437184','-max_alloc','201326592','-threads','2',
        '-f',webm?'matroska':'mov','-i',path,'-map','0:v:0','-map','0:a:0?','-t',long?'31':'7','-fps_mode','passthrough',
        '-progress','pipe:1','-f','null','-'],{windowsHide:true,timeout:45000,maxBuffer:65536,signal});
    if(Number([...stdout.matchAll(/^frame=(\d+)/gmu)].at(-1)?.[1])!==frames)throw invalid();
    return {frames,fps,reference,sound:!!a};
  }catch(error){
    if(error.code==='ENOENT')throw new StudioError('Install FFmpeg and ffprobe on the Studio host.',409);
    throw reject();
  }
}

async function retain(store,libraryFiles,canDirect,p,media,input,check,signal,upload){
  const titles=upload===captioned,replay=upload===replayClip,first=upload===firstPass;
  const title=required(input.title,'Shot title',80);
  if(!title.isWellFormed()||/[\p{Cc}\u2028\u2029]/u.test(title))throw new StudioError('Use a one-line shot title.');
  const {frames,fps,reference,sound}=await inspect(media.path,input,signal,upload);
  check();
  const info=replay||first?{title,tool:first?'GameBrain · First pass upload':'GameBrain · Replay upload',
    label:frames+' frames · '+fps+' fps · silent',
    credit:(first?'First pass':'Replay')+' · Reference f'+reference+' · '+media.ext.slice(1).toUpperCase()+' '+input.digest,
    rights:'Private clip. Review picture and permissions before release.'}:{title,tool:titles?'GameBrain · Titles and captions':'GameBrain · Printed artwork',
    label:frames+' frames · '+fps+' fps · '+(sound?'sound':'silent'),
    credit:(titles?'Captioned preview · First hold f':'Browser print · Reference f')+reference+' · MP4 '+input.digest,
    rights:titles?'Private shot. Check picture, text and sound permissions before sharing.':'Private shot. Check footage, artwork and sound permissions before sharing.'};
  const filename=first?'first-pass'+media.ext:replay?'replay'+media.ext:titles?'captioned.mp4':'printed.mp4';
  const [saved]=await libraryFiles.retainGeneratedFiles([{filename,path:media.path}],([file])=>{
    check();
    if(file.sha256!==input.digest||file.preview!==(media.ext==='.webm'?'video/webm':'video/mp4')){
      if(first)throw new StudioError('The video copy changed. Pin the finished video again.',409);
      if(replay)throw new StudioError('The replay copy changed. Save this clip again.',409);
      throw changed();
    }
    return [store.library.pinReviewedMovie(p,info,file,check)];
  });
  check();
  const {assetId,versionId}=saved;
  await libraryFiles.verify(store.library.version(assetId,versionId));
  check();
  return {link:'/studio/library/assets/'+assetId+'#version-'+versionId,
    ...frames/fps>=.1&&libraryFiles.checkFootage&&{assembly:'/studio/projects/'+p+'/content/assembly?clip='+versionId},
    ...libraryFiles.checkFootage&&takeLink(p,versionId,reference,fps,frames),
    ...canDirect&&frames>=2&&[24,30].includes(fps)&&reviewLinks(p,versionId,reference,fps)};
}

async function convert(engine,printer,request,response,work,signal,check,formData){
  let source;
  if(request.headers['content-type']?.split(';')[0]==='application/x-www-form-urlencoded'){
    const {card}=await formData(request,48,['card']);
    if(card!=='silent')throw invalid();
  }else{
    const options={...profile,fields:new Set(['clock','digest'])};
    const {media,input}=await readUpload(request,multipart(request,options),work,options);
    check();
    await inspect(media.path,input,signal);
    const digest=createHash('sha256');
    for await(const chunk of createReadStream(media.path,{signal}))digest.update(chunk);
    if(digest.digest('hex')!==input.digest)throw changed();
    source=media.path;
  }
  check();
  const {path,size,type}=await printer.convertPrint(engine,source,work,signal);
  check();
  response.writeHead(200,{'Content-Type':type,'Content-Length':size,'Cross-Origin-Resource-Policy':'same-origin'});
  await pipeline(createReadStream(path),response);
}

export function createPrintIntake({store,libraryFiles,scratchRoot,canDirect,printer}){
  let busy=false;
  return async function intake([,p,action],{request,response,query,reply,check,formData}){
    response.setHeader('Cache-Control','private, no-store');
    const pin=['pin','titles','replay','first'].includes(action);
    const upload=action==='first'?firstPass:action==='replay'?replayClip:action==='titles'?captioned:profile;
    if(query.size)throw new StudioError(upload.selection);
    store.project(p);
    if(!pin){
      if(!printer)throw new StudioError('Enable local film conversion on your Studio host.',409);
      if(request.method==='GET'){
        const template=await printer.printTemplate(action);
        check();
        return reply(response,template);
      }
    }
    if(request.method!=='POST')throw new StudioError('Use the finished movie in Studio.',405);
    if(!scratchRoot||pin&&!libraryFiles?.retainGeneratedFiles)throw new StudioError('Enable the Library and media folder on your Studio host.',409);
    if(busy)throw new StudioError('Another shot is being checked. Try again in a moment.',409);
    busy=true;
    let work,saved;
    const abort=new AbortController(),cancel=()=>abort.abort();
    response.once('close',cancel);
    try{
      check();
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      work=await mkdtemp(join(scratchRoot,'printed-'));
      if(!pin)return await convert(action,printer,request,response,work,abort.signal,check,formData);
      const {media,input}=await readUpload(request,multipart(request,upload),work,upload);
      check();
      saved=await retain(store,libraryFiles,canDirect,p,media,input,check,abort.signal,upload);
    }finally{
      response.off('close',cancel);
      if(!request.complete)request.resume();
      busy=false;
      if(work)await rm(work,{recursive:true,force:true,maxRetries:4});
    }
    // A successful pin means the temporary upload has been discarded.
    return reply(response,{saved});
  };
}
