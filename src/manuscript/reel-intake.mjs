import {execFile} from 'node:child_process';
import {mkdir,mkdtemp,rm,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {inspectMedia} from '../inspect-media.mjs';
import {multipart,readUpload} from '../media-upload.mjs';
import {StudioError} from '../studio-fields.mjs';

const execute=promisify(execFile);
const profile={
  name:'chapter',metadata:false,fields:new Set(['title']),
  formats:{'.mp4':'mov','.mov':'mov','.webm':'matroska,webm','.png':'png_pipe','.jpg':'jpeg_pipe','.jpeg':'jpeg_pipe'},
  selection:'Choose one MP4, MOV, WebM, PNG or JPEG from this device.',
  size:'Choose one file up to 128 MiB.'
};
const invalid=()=>new StudioError('Could not read this image or recording. Try another file or export an MP4 or PNG.');
const tooLong=()=>new StudioError('Trim this recording to three minutes or less and try again.');
const maxVideo=240*1024*1024,maxStill=4*1024*1024,seconds=180,fps=24;

async function inspect(path,probe,format){
  const report=await inspectMedia(path,{executable:probe,formatWhitelist:format});
  const videos=report.streams.filter(s=>s.type==='video');
  const [video]=videos;
  const audio=report.streams.find(s=>s.type==='audio');
  if(videos.length!==1||!(video.width>0&&video.height>0)||video.width*video.height>33554432)throw invalid();
  return {video,audio,duration:video.durationSeconds??report.durationSeconds};
}

// Keep the whole composition. Limit the working copy, including portrait
// pictures after autorotation, without using the input file's metadata.
function fit(still){
  const [w,h]=still?[1280,720]:[1920,1080];
  const height=`min(ih,min(if(gte(dar,1),${h},${w}),if(gte(dar,1),${w},${h})/dar))`;
  return `scale=w='max(2,trunc(${height}*dar/2)*2)':h='max(2,trunc(${height}/2)*2)',setsar=1`;
}
function audioTrack({video,audio}){
  if(!audio)return ['-an'];
  const lag=(audio.startSeconds??video.startSeconds??0)-(video.startSeconds??0);
  if(!Number.isFinite(lag)||Math.abs(lag)>seconds)throw invalid();
  const shift=Math.round(lag*48000);
  return ['-map','0:a:0','-af',`asetpts=PTS-STARTPTS+(${shift})/48000/TB,aresample=48000:async=1:first_pts=0,apad`,
    '-c:a','aac','-b:a','160k','-ac','2','-shortest'];
}
async function prepare({path:source,ext},work,{executable,probe}){
  const format=profile.formats[ext];
  const still=format==='png_pipe'||format==='jpeg_pipe';
  const media=await inspect(source,probe,format);
  if(!still&&media.duration>seconds+.02)throw tooLong();
  const filename=still?'camera.png':'camera.mp4';
  const path=join(work,filename);
  const options=still?
    ['-frames:v','1','-vf',fit(true),'-an','-c:v','png','-threads','1','-f','image2','-update','1']:
    ['-vf','setpts=PTS-STARTPTS,fps=24:start_time=0,'+fit(false),'-c:v','libx264','-threads','2','-preset','veryfast',
      '-crf','16','-pix_fmt','yuv420p','-maxrate','9M','-bufsize','18M',...audioTrack(media),'-movflags','+faststart',
      '-t',String(seconds+1),'-fs',String(maxVideo)];
  await execute(executable,['-v','error','-nostdin','-xerror','-abort_on','empty_output','-protocol_whitelist','file',
    '-format_whitelist',format,'-max_pixels','33554432','-max_alloc','201326592','-threads','2',
    '-f',format.split(',')[0],'-i',source,'-map','0:v:0','-map_metadata','-1','-map_chapters','-1',
    '-filter_threads','1',...options,'-n',path],{windowsHide:true,timeout:180000,maxBuffer:65536});
  const file=await stat(path);
  if(!file.isFile()||!file.size||file.size>=(still?maxStill:maxVideo))throw invalid();
  const copy=await inspect(path,probe,still?'png_pipe':'mov');
  if(still){
    if(copy.video.codec!=='png'||copy.audio)throw invalid();
    return {path,filename,frames:1,audio:false};
  }
  const frames=copy.video.frameCount;
  if(frames>seconds*fps)throw tooLong();
  if(copy.video.codec!=='h264'||copy.video.frameRate!=='24/1'||!Number.isSafeInteger(frames)||frames<1||
    !copy.duration||Math.abs(copy.duration*fps-frames)>.01||!!media.audio!==!!copy.audio||
    copy.audio&&(copy.audio.codec!=='aac'||copy.audio.sampleRate!==48000))throw invalid();
  return {path,filename,frames,audio:!!copy.audio};
}

export async function importTake({request,check,save},options){
  let work;
  try{
    check();
    const parser=multipart(request,profile);
    await mkdir(options.scratchRoot,{recursive:true,mode:0o700});
    work=await mkdtemp(join(options.scratchRoot,'take-'));
    const {media,input}=await readUpload(request,parser,work,profile);
    check();
    const title=(input.title??'').trim();
    if(title.length>120||/[\u0000-\u001f\u007f]/u.test(title))throw new StudioError('Use a short name up to 120 characters.');
    let file;
    try{
      file=await prepare(media,work,options);
    }catch(error){
      if(error instanceof StudioError)throw error;
      if(error.code==='ENOENT')throw new StudioError('Install FFmpeg and ffprobe on the Studio host.',409);
      throw invalid();
    }
    check();
    return await save(file,title);
  }finally{
    if(!request.complete)request.resume();
    if(work)await rm(work,{recursive:true,force:true,maxRetries:3});
  }
}
