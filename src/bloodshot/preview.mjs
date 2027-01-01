import {bloodshotRelease} from './release.mjs';
import {spawn} from 'node:child_process';
import {fullTreatment} from './full-treatment.mjs';
import {inspectionRange} from './observation.mjs';
import {followDetail} from './follow.mjs';
import {trackingWindow} from './follow-window.mjs';
import {applyMovieLight,movieCorrection} from './movie-light.mjs';
import {comparePictures} from './picture-pair.mjs';
import {inspectMoment} from './inspect.mjs';
import {mkdir,mkdtemp,rm,statfs,writeFile} from 'node:fs/promises';
import {delimiter,isAbsolute,join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {regularFile} from '../studio-files.mjs';
import {encodedLevels} from './balance.mjs';
import {soundEnvelope} from './sound-envelope.mjs';
import {StudioError} from '../studio-fields.mjs';
import {previewHost,wslJob} from './host.mjs';
import {inspectMedia} from '../inspect-media.mjs';
import {copyClock} from './clock-copy.mjs';

const MiB=1024*1024;
const invalid=()=>new StudioError('Choose a preview of up to 30 seconds inside the edit.');
const unavailable=()=>new StudioError('Check Bloodshot 0.1.1 or 0.1.2, FFmpeg 8 and the source files on the Studio host.',409);
const checkMovie=()=>new StudioError('The rendered movie did not match this edit. Check the frame rate and source tracks.',409);
const check=(value,error)=>{if(!value)throw error();};

export function previewFrames(project,fields){
  const {first,until,mark,captions,follow,frameA,frameB,audio,keep,gradeFrame,light,warmth}=fields;
  const grading=[gradeFrame,light,warmth,fields.gradeVersion].some(n=>n!==undefined);
  if(fields.cues!==undefined&&(fields.cues!=='find'||grading||[mark,captions,follow,frameA,frameB].some(n=>n!==undefined)))
    throw new StudioError('Find sound cues on a separate movie preview.');
  if(grading&&[mark,captions,follow,frameA,frameB,keep].some(n=>n!==undefined))
    throw new StudioError('Preview the color change separately from inspection or tracking.');
  const fps=Number(project.rate);
  const frames=Math.max(...project.clips.filter(c=>c.track===0).map(c=>c.at+c.duration));
  const number=n=>typeof n==='string'&&/^(0|[1-9]\d{0,5})$/u.test(n);
  if(frameA!==undefined||frameB!==undefined){
    if(!number(frameA)||!number(frameB)||frameA===frameB||+frameA>=frames||+frameB>=frames||
        [first,until,mark,captions,follow,audio,keep].some(n=>n!==undefined))
      throw new StudioError('Choose two different frames inside this cut.');
    return {pair:[+frameA,+frameB],fps};
  }
  if(mark!==undefined||follow!==undefined){
    check(number(mark)&&first===undefined&&until===undefined&&captions===undefined,invalid);
    if(follow!==undefined){
      const track=trackingWindow(project,Number(mark),follow);
      if(!track||track.method==='surface'&&keep!==undefined)throw new StudioError('Select a valid detail within at least two consecutive frames of one shot.');
      return track;
    }
    const range=inspectionRange(frames,fps,Number(mark));
    check(range,invalid);
    return range;
  }
  check(number(first)&&number(until)&&+first<+until&&+until<=frames&&+until-+first<=30*fps,invalid);
  const range={first:+first,until:+until,frames:+until-+first,fps};
  if(grading)range.correction=movieCorrection(project,fields,range);
  return range;
}

function environment(dir){
  // Only the trusted host configuration locates the CLI and its libraries.
  // Do not pass Studio sessions or provider keys into the render process.
  const paths=s=>(s??'').split(delimiter).filter(p=>isAbsolute(p)).join(delimiter);
  const env={...(process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{}),PATH:paths(process.env.PATH),HOME:dir,TMPDIR:dir,XDG_RUNTIME_DIR:dir,XDG_CACHE_HOME:dir,LC_ALL:'C'};
  if(process.env.LD_LIBRARY_PATH)env.LD_LIBRARY_PATH=paths(process.env.LD_LIBRARY_PATH);
  return env;
}

export {execute as runPreviewCommand};
function execute(host,cwd,args,signal,limit,report=false){
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const job=host.wsl?wslJob(host,cwd,args,limit):{file:host.executable,args,env:environment(cwd)};
    const child=spawn(job.file,job.args,{cwd,env:job.env,windowsHide:true,detached:process.platform!=='win32',
      stdio:[host.wsl?'pipe':'ignore',report?'ignore':'pipe',report?'pipe':'ignore']});
    child.stdin?.on('error',()=>{});
    const data=[];
    let size=0,stopped=false,grace;
    const stop=()=>{
      if(stopped)return;
      stopped=true;
      if(host.wsl){
        child.stdin.end();
        grace=setTimeout(()=>child.kill(),4000);
        return;
      }
      // Bloodshot starts FFmpeg. Stop this new POSIX group together.
      if(process.platform==='win32'){child.kill();return;}
      if(child.pid)try{process.kill(-child.pid,'SIGKILL');}catch{child.kill('SIGKILL');}
    };
    const timeout=setTimeout(stop,limit);
    signal.addEventListener('abort',stop,{once:true});
    (report?child.stderr:child.stdout).on('data',chunk=>{
      size+=chunk.length;
      if(size>(args[0]==='track'&&args.includes('surface')?524288:args[0]==='track'||args[1]==='audio-keys'?262144:65536))stop();
      else data.push(chunk);
    });
    child.on('error',()=>{stopped=true;});
    child.on('close',code=>{
      clearTimeout(timeout);
      clearTimeout(grace);
      signal.removeEventListener('abort',stop);
      if(!stopped&&code===2&&args[0]==='track'&&
        /^\{\s*"error"\s*:\s*"insufficient_reference_texture"\s*\}$/u.test(Buffer.concat(data).toString('utf8').trim())){
        reject(new StudioError('Too little texture in this patch. Choose a larger area, a seam or a clearer frame.',409));
        return;
      }
      // qa --json returns 1 for completed measurements with findings.
      if(stopped||code!==0&&!(args[0]==='qa'&&code===1))reject(unavailable());
      else resolve(Buffer.concat(data).toString('utf8').trim());
    });
  });
}

export async function verifyMovie(movie,receipt,project,range,probe){
  const {frames,first,until}=range;
  check(receipt?.ok&&receipt.frames===frames&&receipt.rate===project.rate&&
    receipt.range?.[0]===first&&receipt.range?.[1]===until&&receipt.codec==='h264'&&Number.isSafeInteger(receipt.bytes),checkMovie);
  return verifyFile(movie,project,range,receipt.audio,receipt.bytes,probe);
}

async function verifyFile(movie,project,range,audio,bytes,probe){
  const [w,h]=project.size;
  const {frames,fps}=range;
  const verifySize=size=>bytes===undefined||bytes===size;

  const {handle,info}=await regularFile(movie);
  try{
    if(info.size>96*MiB)throw new StudioError('The preview exceeds 96 MiB. Choose a shorter range.',409);
    check(info.size>0&&verifySize(info.size),checkMovie);
    const {streams}=await inspectMedia(movie,{...probe,formatWhitelist:'mov'});
    const v=streams.find(c=>c.type==='video'),a=streams.find(c=>c.type==='audio');
    const [n,d]=(v?.frameRate??'').split('/').map(Number);
    check(v?.codec==='h264'&&v.width===w&&v.height===h&&v.frameCount===frames&&n/d===fps,checkMovie);
    check(!!a===audio&&(!a||a.codec==='aac')&&streams.length===(a?2:1),checkMovie);
    return handle;
  }catch(error){
    await handle.close();
    throw error;
  }
}

// Never pass an uploaded JSON or a Library filename to a native process.
// Both callers rebuild the project from an exact saved Studio timeline.
export function createBloodshotPreview({executable,distro,user,libraryFiles,scratchRoot,ffmpeg=process.env.GAMEBRAIN_FFMPEG??'ffmpeg'}){
  const host=previewHost(executable,distro,user);
  if(!host)return;
  let busy=false;
  return async function preview(response,kit,fields,recheck,keep,review){
    if(busy)throw new StudioError('A Bloodshot preview is already running. Try again when it finishes.',409);
    const {project,files}=kit;
    const range=previewFrames(project,fields);
    if(range.method==='compare'&&keep)throw new StudioError('Choose a path to keep first.');
    const controller=new AbortController(),signal=controller.signal;
    const cancel=()=>controller.abort();
    const current=()=>{
      if(response.destroyed)cancel();
      signal.throwIfAborted();
      recheck();
    };
    response.once('close',cancel);
    let dir,reading;
    busy=true;
    try{
      current();
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      dir=await mkdtemp(join(scratchRoot,'bloodshot-'));
      const {bsize,bavail}=await statfs(dir);
      const bytes=files.reduce((total,item)=>total+item.version.size,0);
      const temporary=Math.max(0,...files.filter(f=>f.clock).map(f=>f.version.size));
      if(bytes+temporary+512*MiB>bsize*bavail||bytes>2048*MiB)
        throw new StudioError('Use the editable ZIP for large projects. A local preview needs space for up to 2 GiB of sources and 512 MiB free.',409);
      check(bloodshotRelease(await execute(host,dir,['--version'],signal,10000)),unavailable);
      await mkdir(join(dir,'media'),{mode:0o700});
      for(const {path,version,clock} of files){
        current();
        check(/^media\/source\d{2}\.(mp4|webm|wav|mp3)$/u.test(path),unavailable);
        await writeFile(join(dir,path),libraryFiles.archiveChunks(version),{flag:'wx',mode:0o600,signal});
        if(clock){
          current();
          await copyClock(dir,path,clock,args=>execute({executable:ffmpeg},dir,args,signal,60000));
        }
      }
      current();
      await writeFile(join(dir,'cut.json'),JSON.stringify(project),{flag:'wx',mode:0o600,signal});
      const command=async args=>{
        current();
        return JSON.parse(await execute(host,dir,args,signal,30000));
      };
      if(range.pair){
        reading=await comparePictures({dir,range,project,command});
      }else{
        const args=['project','render','cut.json','--from','f'+range.first,'--to','f'+range.until,'-o','review.mp4'];
        const receipt=JSON.parse(await execute(host,dir,args,signal,120000));
        const handle=await verifyMovie(join(dir,'review.mp4'),receipt,project,range);
        let trial;
        try{
          current();
          if(range.mark!==undefined){
            if(range.roi){
              reading=await followDetail({range,project,command,handle,receipt});
              current();
              if(keep)reading=await keep(reading,current);
            }
            else reading=await inspectMoment({dir,range,project,sound:receipt.audio,command,
              decode:args=>{
                current();
                return execute({executable:ffmpeg},dir,args,signal,20000);
              }});
            current();
          }else{
            let proof,action,envelope,mix;
            if(range.correction){
              if(fields.treatment==='full'){
                await fullTreatment({dir,ffmpeg,env:environment(dir),size:project.size,range,signal});
              }else await applyMovieLight(dir,range.correction,args=>{
                current();
                return execute({executable:ffmpeg},dir,args,signal,120000);
              },signal);
              const path=join(dir,'trial.mp4');
              trial=await verifyFile(path,project,range,receipt.audio);
              if(review)({proof,saved:reading}=await review({handle:trial,path,current,range,sound:receipt.audio}));
              current();
            }
            if(!reading){
              envelope=fields.cues?await soundEnvelope(command,range,receipt.audio):null;
              current();
              if(envelope&&receipt.audio&&!fields.keep){
                const levels=await encodedLevels(args=>execute({executable:ffmpeg},dir,args,signal,20000,true));
                current();
                mix=JSON.stringify({groups:kit.groups??[],levels});
              }
              if(envelope&&review){
                ({action,saved:reading}=await review({handle,range,project,current,bytes:receipt.bytes,envelope}));
                current();
              }
            }
            if(!reading){
              response.writeHead(200,{'Cache-Control':'private, no-store','Content-Type':'video/mp4',
                ...(action?{'X-GameBrain-Action':action}:{}),
                ...(proof?{'X-GameBrain-Review':proof}:{}),
                ...(mix?{'X-GameBrain-Mix':mix}:{}),
                ...(envelope?{'X-GameBrain-Envelope':envelope}:{}),
                'Content-Disposition':trial?'inline; filename="light-preview.mp4"':'inline; filename="bloodshot-preview.mp4"'});
              // Send the final HTTP chunk only after cleanup. A browser can
              // immediately request B as soon as the body for A is complete.
              await pipeline((trial||handle).createReadStream({start:0,autoClose:false}),response,{end:false});
            }
          }
        }finally{await Promise.all([handle.close(),trial?.close()]);}
      }
    }catch(error){
      if(!response.destroyed)throw error instanceof StudioError?error:unavailable();
    }finally{
      response.removeListener('close',cancel);
      try{if(dir)await rm(dir,{recursive:true,force:true,maxRetries:3});}
      finally{busy=false;}
    }
    if(response.destroyed)return;
    if(reading){
      current();
      response.writeHead(200,{'Cache-Control':'private, no-store','Content-Type':'application/json'});
      response.end(JSON.stringify(reading));
    }else response.end();
  };
}
