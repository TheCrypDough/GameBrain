import {bloodshotRelease} from './release.mjs';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,rm,statfs,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {inspectMedia} from '../inspect-media.mjs';
import {regularFile} from '../studio-files.mjs';
import {StudioError} from '../studio-fields.mjs';
import {createBloodshotPreview,runPreviewCommand} from './preview.mjs';
import {performanceJob} from './pose-fit.mjs';
import {cameraJob} from './camera-job.mjs';
import {daylightJob} from './daylight-job.mjs';
import {previewHost} from './host.mjs';
import {savedTake} from './take-route.mjs';
import {reframe} from './reframe-render.mjs';
import {playableCrop} from './crop-choice.mjs';
import {followDetail,readMotion} from './follow.mjs';
import {trackBox,surfaceBox,clipRange} from './follow-window.mjs';
import {sourceFrames} from './project.mjs';

const MiB=1024*1024;
const invalid=()=>new StudioError('Pick a moment and a place in a pinned video.');
const failed=()=>new StudioError('Could not make this excerpt. Check the video, FFmpeg and ffprobe, or try a shorter range.',409);
const stale=()=>new StudioError('This video is no longer pinned. Reopen the project and choose a pinned version.',409);
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

// A branch begins at an exact frame. Unlike a tracking window, never
// slide the selected interval earlier to make it fit inside the source.
function endingSelection({source,first,last,rate,sound}){
  const frame=/^(0|[1-9]\d{0,7})$/u;
  const frames=Number(last)-Number(first)+1;
  if(!/^[a-f0-9-]{36}$/u.test(source)||!frame.test(first)||!frame.test(last)||!['24','30'].includes(rate)||
    !['silent','source'].includes(sound)||frames<2||frames>Number(rate)*6)
    throw new StudioError('Choose at least two frames and up to six seconds for an ending.');
  return {method:'ending',id:source,first:Number(first),fps:Number(rate),frames,sound};
}

function selection(fields,enabled){
  const {source,frame,rate,length,area,sound,method}=fields;
  if(!/^[a-f0-9-]{36}$/u.test(source)||!/^(0|[1-9]\d{0,7})$/u.test(frame)||!['24','30'].includes(rate)||
    !['1','2','3','4','5','6'].includes(length)||!['silent','source'].includes(sound)||
    !['hold','follow','turn','plane','compare','surface'].includes(method))throw invalid();
  if((method==='compare'||method==='surface')&&(fields.keep!==undefined||fields.render!==undefined||fields.take!==undefined))
    throw new StudioError('Choose a path to keep first.');
  if(method!=='hold'&&!enabled)throw new StudioError('Use Hold here or configure Bloodshot on the Studio host.',409);
  const box=/^(0|[1-9]\d{0,2}|1000),(0|[1-9]\d{0,2}|1000),(12|20|32|48|64)$/u.exec(area);
  if(!box)throw invalid();
  const [x,y,size]=box.slice(1).map(Number);
  return {id:source,mark:Number(frame),fps:Number(rate),seconds:Number(length),sound,method,x,y,size};
}


// The preview decoder defaults untagged SD to BT.601, while the
// browser encoder's decoder assumes BT.709. Declare missing SDR hints
// on this private excerpt so the two paths see the same colors.
export function printColor(picture){
  const {matrix,transfer,primaries}=picture.colorTags??{};
  const lines=picture.rotation%180?picture.width:picture.height;
  const missing=tag=>!tag||tag==='unknown'||tag==='unspecified';
  if(!missing(transfer)&&!['bt709','smpte170m','iec61966-2-1'].includes(transfer))return [];
  return [
    ...missing(matrix)?['-colorspace',lines<=576?'smpte170m':'bt709']:[],
    ...missing(transfer)?['-color_trc','bt709']:[],
    ...missing(primaries)?['-color_primaries','bt709']:[]
  ];
}

async function excerpt(dir,input,range,sound,ffmpeg,signal,color){
  const {fps,frames,first}=range;
  const scale="scale=w='max(2,2*trunc(min(min(1280,iw*sar),1280*dar)/2))':h='max(2,2*trunc(min(min(1280,ih),1280/dar)/2))',setsar=1";
  const file=join(dir,'review.mp4');
  const audio=sound?['-map','0:a:0','-af','aresample=async=1:first_pts=0,apad','-c:a','aac','-ar','48000','-ac','2']:['-an'];
  const args=['-nostdin','-v','error','-xerror','-n','-filter_threads','1','-protocol_whitelist','file',
    '-format_whitelist',input.endsWith('.mp4')?'mov':'webm,matroska','-threads','2',
    '-ss',String(first/fps),'-i',input,'-map','0:v:0',...audio,'-sn','-dn','-map_metadata','-1','-map_metadata:s','-1','-map_chapters','-1',
    '-vf','fps='+fps+','+scale,'-c:v','libx264','-preset','veryfast','-threads','2','-pix_fmt','yuv420p',
    ...color,'-crf','18','-t',String(frames/fps),'-fs',String(24*MiB),'-movflags','+faststart',file];
  try{
    await runPreviewCommand({executable:ffmpeg},dir,args,signal,60000);
    const {streams}=await inspectMedia(file,{formatWhitelist:'mov'});
    const [v,a]=streams;
    const [n,d]=(v?.frameRate??'').split('/').map(Number);
    if(streams.length!==(sound?2:1)||v?.type!=='video'||v.codec!=='h264'||v.frameCount!==frames||n/d!==fps||
      v.width<2||v.height<2||v.width>1280||v.height>1280||(sound&&a?.codec!=='aac'))throw failed();
    return {file,width:v.width,height:v.height};
  }catch{throw failed();}
}

async function derive(dir,version,report,spec,options,host,current,signal){
  const pictures=report.streams.filter(t=>t.type==='video');
  const [picture]=pictures;
  if(pictures.length!==1||picture.width<16||picture.height<16||picture.width*picture.height>4096*2160||
    (picture.rotation??0)%90!==0)throw failed();
  const duration=picture.durationSeconds??report.durationSeconds;
  const ending=spec.method==='ending';
  const range=ending?{fps:spec.fps,first:spec.first,frames:spec.frames}:clipRange(duration,spec.mark,spec.fps,spec.seconds);
  if(ending&&!(range.first+range.frames<=sourceFrames(picture,duration,spec.fps)))
    throw new StudioError('The ending extends past the picture. Choose an earlier last frame.');
  if(!range)throw invalid();
  const input=version.preview==='video/mp4'?'source.mp4':'source.webm';
  await writeFile(join(dir,input),options.libraryFiles.archiveChunks(version),{flag:'wx',mode:0o600,signal});
  current();
  const sound=spec.sound==='source'&&report.streams.some(t=>t.type==='audio');
  const ffmpeg=options.ffmpeg??process.env.GAMEBRAIN_FFMPEG??'ffmpeg';
  const color=ending||spec.method==='surface'?printColor(picture):[];
  const {file,width,height}=await excerpt(dir,input,range,sound,ffmpeg,signal,color);
  current();
  const {handle,info}=await regularFile(file);
  try{
    if(info.size<=0||info.size>=24*MiB)throw failed();
    if(ending){
      const bytes=await handle.readFile();
      if(bytes.length!==info.size)throw failed();
      return {...range,width,height,sound,movie:bytes.toString('base64')};
    }
    const size=[width,height],receipt={bytes:info.size};
    const {x,y}=spec;
    range.roi=(spec.method==='surface'?surfaceBox:trackBox)(width,height,x,y,spec.size);
    if(spec.method==='hold'){
      const point={x:Math.min(width-1,Math.round(x*width/1000)),y:Math.min(height-1,Math.round(y*height/1000)),fixed:true};
      return await readMotion(range,size,Array(range.frames).fill(point),handle,receipt);
    }
    if(!bloodshotRelease(await runPreviewCommand(host,dir,['--version'],signal,10000)))throw failed();
    const command=async args=>{
      current();
      return JSON.parse(await runPreviewCommand(host,dir,args,signal,30000));
    };
    return await followDetail({command,project:{size},range:{...range,method:spec.method},handle,receipt});
  }finally{await handle.close();}
}

export function motionTools(options){
  const {libraryFiles,scratchRoot,executable,distro,user}=options;
  const host=previewHost(executable,distro,user);
  const preview=createBloodshotPreview(options);
  let active=false;
  // Playback and tracking draw on the same workstation and scratch budget.
  function exclusive(fn){
    return async(...args)=>{
      if(active)throw new StudioError('A clip is already being prepared. Try again in a moment.',409);
      active=true;
      try{return await fn(...args);}finally{active=false;}
    };
  }
  async function prepare({store,p,response,fields,check,detail,take,play,ending}){
    if((detail||take&&!play)&&fields.render===undefined)throw invalid();
    const spec=detail||take?null:ending?endingSelection(fields):selection(fields,!!host);
    const {library}=store;
    const savedClip=detail?library.playable.source(p,detail):take?library.reframes.source(p,take):null;
    const id=savedClip?savedClip.media.id:spec.id;
    const base=library.videoSource(p,id);
    const version=library.version(base.asset_id,id);
    if(version.size>2048*MiB)throw new StudioError('Choose a pinned video of at most 2 GiB.',409);
    const controller=new AbortController();
    const stop=()=>controller.abort();
    const current=()=>{
      check();
      if(controller.signal.aborted||response.destroyed||library.videoSource(p,id).sha256!==version.sha256)throw stale();
    };
    let dir;
    response.once('close',stop);
    try{
      current();
      const report=await libraryFiles.checkFootage(version,0,true,!!ending||spec?.method==='surface');
      current();
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      const {bsize,bavail}=await statfs(scratchRoot);
      if(bsize*bavail<version.size+512*MiB)throw new StudioError('Make room for this video and 512 MiB of working space.',409);
      dir=await mkdtemp(join(scratchRoot,'bloodshot-'));
      const crop=reading=>reframe({dir,reading,p,library,libraryFiles,current,value:fields.render,
        ffmpeg:options.ffmpeg??process.env.GAMEBRAIN_FFMPEG??'ffmpeg',signal:controller.signal,source:id});
      if(savedClip){
        await writeFile(join(dir,'review.mp4'),libraryFiles.archiveChunks(version),{flag:'wx',mode:0o600,signal:controller.signal});
        current();
        if(take&&play)return await playableCrop({dir,p,library,libraryFiles,current,
          ffmpeg:options.ffmpeg??process.env.GAMEBRAIN_FFMPEG??'ffmpeg',signal:controller.signal},savedClip,fields);
        return await crop(savedClip.track);
      }
      const data=await derive(dir,version,report,spec,options,host,current,controller.signal);
      current();
      if(ending)return data;
      // Two pinned takes can have identical frames. Keep the creator's chosen
      // source, timing, sound and placement attached to that particular preview.
      if(data.paths){
        for(const path of data.paths){
          const choice={...spec,method:path.method??'follow'};
          path.proof=hash([version.sha256,choice,path.proof]);
        }
        return data;
      }
      data.proof=hash([version.sha256,spec,data.proof]);
      if(fields.take!==undefined){
        const origin={kind:'library',id:spec.id,sound:spec.sound,method:spec.method};
        const saved=await library.reframes.start(libraryFiles,p,origin,data,fields.take,current);
        current();
        return savedTake(p,saved);
      }
      if(fields.render!==undefined)return await crop(data);
      if(fields.keep===undefined)return data;
      const origin={kind:'library',id:spec.id,sound:spec.sound,method:spec.method,stamp:hash([version.sha256,spec])};
      const saved=await library.playable.start(libraryFiles,p,origin,data,fields.keep,current);
      current();
      return {...saved,link:'/studio/projects/'+p+'/content/details/'+saved.id};
    }catch(error){
      if(!response.destroyed)throw error instanceof StudioError?error:failed();
    }finally{
      response.off('close',stop);
      if(dir)await rm(dir,{recursive:true,force:true,maxRetries:3});
    }
  }
  return {bloodshotPreview:preview&&exclusive(preview),playableClip:exclusive(prepare),
    performanceFit:host&&exclusive(performanceJob(host,options)),
    cameraFit:host&&exclusive(cameraJob(host,options)),
    daylightMeter:host&&exclusive(daylightJob(host,options))};
}
