import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {copyMovie} from '../film-print/opening.mjs';
import {inspectMedia} from '../inspect-media.mjs';
import {StudioError} from '../studio-fields.mjs';
import {choicePreview,choiceCheck} from '../worlds/choice.mjs';
import {pathStory} from '../worlds/path.mjs';
import {storyWords} from '../worlds/sampler.mjs';
import {samplerPage} from '../worlds/sampler-page.mjs';
import {sceneRehearsal,takeRehearsal,storySampler} from '../game-cinematics.mjs';

const run=promisify(execFile);
const maxBytes=20*1024*1024;
const invalid=()=>new StudioError('Choose a pinned take of up to 30 seconds. Check the trim and local FFmpeg.',409);

async function prepare(files,work,asset,take,check,signal){
  const movie=asset.preview==='video/mp4';
  const input=join(work,movie?'source.mp4':'source.webm'),output=join(work,'trial.mp4');
  const seconds=(take.end_ms-take.start_ms)/1000;
  await copyMovie(files,asset,input,check);
  check();
  const source=await inspectMedia(input,{formatWhitelist:movie?'mov':'matroska,webm',signal});
  const video=source.streams.find(track=>track.type==='video');
  if(!video?.width||!video.height||video.width*video.height>9437184||
      !(Math.round((video.durationSeconds??source.durationSeconds)*1000)>=take.end_ms))throw invalid();
  // Decode the trim instead of copying a previous keyframe. Only the first
  // picture and optional sound stream go into the small playback copy.
  const args=['-nostdin','-v','error','-xerror','-abort_on','empty_output',
    '-protocol_whitelist','file','-max_pixels','9437184','-max_alloc','201326592','-threads','2',
    '-ss',String(take.start_ms/1000),'-f',movie?'mov':'matroska','-i',input,
    '-t',String(seconds),'-map','0:v:0','-map','0:a:0?','-map_metadata','-1','-map_metadata:s','-1','-map_chapters','-1',
    '-filter_threads','1','-vf',"scale=w='min(960,iw)':h='min(960,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
    '-c:v','libx264','-threads','2','-preset','veryfast','-crf','19','-maxrate','4M','-bufsize','4M',
    '-pix_fmt','yuv420p','-fps_mode','vfr','-c:a','aac','-ac','2','-ar','48000','-b:a','160k',
    '-movflags','+faststart','-fs',String(maxBytes),output];
  await run(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',args,{signal,windowsHide:true,timeout:90000,maxBuffer:65536});
  check();
  const size=(await stat(output)).size;
  if(!size||size>=maxBytes)throw invalid();
  const result=await inspectMedia(output,{formatWhitelist:'mov',signal});
  const track=result.streams.find(s=>s.type==='video');
  if(track?.codec!=='h264'||!(track.frameCount>0)||!(Math.abs(track.durationSeconds-seconds)<.09)||
      !(Math.abs(result.durationSeconds-seconds)<.09))throw invalid();
  return readFile(output);
}

export function takeTrials({store,libraryFiles,scratchRoot}){
  if(!libraryFiles?.withVerifiedVersion||!scratchRoot)return;
  let busy=false;
  return async function trial(p,id,{request,response,query,check,formData,page},story=false){
    const scene=story&&request.method==='GET'&&query.size===1&&query.has('choice');
    if((query.size&&!scene)||!['GET','POST'].includes(request.method))throw invalid();
    const take=store.takes.get(p,id);
    const pin=store.library.videoSource(p,take.file);
    if(take.end_ms-take.start_ms>30000||!(pin.size>0&&pin.size<=256*1024*1024))throw invalid();
    if(request.method==='GET'){
      if(scene){
        const selection=choicePreview(store.storyLab,p,query.get('choice'));
        response.setHeader('Content-Type','application/json; charset=utf-8');
        return response.end(JSON.stringify(selection));
      }
      if(story){
        response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
          "; script-src 'self'; media-src blob:; connect-src 'self'");
        return page(response,samplerPage(p,take,store.storyLab.reviewedChoices(p)));
      }
      const game=takeRehearsal();
      response.setHeader('Content-Security-Policy',game.policy);
      return page(response,game.html);
    }
    const fields=story&&await formData(request,65536,['title','credit','passage','consent'],['ending','choice','decision','includeChoices']);
    const words=story&&storyWords({ending:'',...fields});
    const chosen=story&&choiceCheck(store.storyLab,p,fields);
    const mode=story?'story':(await formData(request,128,['mode'])).mode;
    if(!story&&mode!=='offline'&&mode!=='preview')throw invalid();
    if(busy)throw new StudioError('Another take is being prepared. Try again in a moment.',409);
    const controller=new AbortController();
    const abort=()=>controller.abort();
    const current=()=>{
      check();
      if(controller.signal.aborted||store.library.videoSource(p,take.file).sha256!==pin.sha256)throw invalid();
    };
    let work;
    busy=true;
    response.once('close',abort);
    try{
      current();
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      work=await mkdtemp(join(scratchRoot,'take-'));
      const asset=store.library.version(pin.asset_id,take.file);
      const bytes=await prepare(libraryFiles,work,asset,take,current,controller.signal);
      current();
      if(story){
        const copy=chosen?pathStory(bytes,words,chosen()):storySampler(bytes,words);
        response.setHeader('Content-Type','application/octet-stream');
        response.setHeader('Content-Disposition','attachment; filename="offline-story.html"');
        response.setHeader('Content-Security-Policy',"sandbox; default-src 'none'");
        return response.end(copy.html);
      }
      if(mode==='offline'){
        const game=sceneRehearsal(p,{},{recording:bytes.toString('base64')});
        response.setHeader('Content-Security-Policy',game.policy);
        response.setHeader('Content-Disposition','attachment; filename="signal-keeper-take.html"');
        return page(response,game.html);
      }
      response.setHeader('Content-Type','video/mp4');
      response.setHeader('Content-Length',bytes.length);
      return response.end(bytes);
    }catch(error){
      if(error instanceof StudioError)throw error;
      throw invalid();
    }finally{
      response.off('close',abort);
      try{if(work)await rm(work,{recursive:true,force:true,maxRetries:3})}
      finally{busy=false}
    }
  };
}
