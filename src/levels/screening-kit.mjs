import {execFile} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {mkdir,mkdtemp,rm,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {inspectMedia} from '../inspect-media.mjs';
import {storyWave} from '../story-wave.mjs';
import {StudioError} from '../studio-fields.mjs';
import {returnAnchors,returnSounds} from '../transition-cues.mjs';
import {levelFootage} from './events.mjs';
import {courseKit,downloadCourse} from './kit.mjs';
import {downloadRules,ruleKit} from '../rule-lab/kit.mjs';
import {verifiedLevelMovie} from './movie.mjs';
import {readyCourse} from './route.mjs';
import {streamLibraryZip} from '../library-zip.mjs';
import {savedFilms} from '../film-pack/manifest.mjs';
import {godotScenes} from '../film-pack/godot.mjs';
import {unityScenes} from '../film-pack/unity.mjs';
import {unrealScenes} from '../film-pack/unreal.mjs';

// Godot regenerates the source before running an approved mission. Use
// reproducible Ogg stream serials so the byte checks cover the actual films.
const theora={
  extension:'.ogv',format:'ogg',read:'ogg',codec:'theora',
  encoder:['-fflags','+bitexact','-serial_offset','1','-c:v','libtheora','-q:v','7'],
  support:'Theora and Vorbis'
};
const vp8={
  extension:'.webm',format:'webm',read:'matroska,webm',codec:'vp8',
  encoder:['-c:v','libvpx','-deadline','good','-cpu-used','4','-b:v','3500k','-crf','10'],
  support:'VP8 and Vorbis'
};
const players=new Map([
  ['godot-scenes',{factory:godotScenes,target:theora}],
  ['unity-scenes',{factory:unityScenes,target:vp8}],
  ['unreal-scenes',{factory:unrealScenes,target:vp8}]
]);

const run=promisify(execFile);
const invalid=()=>new StudioError('Choose a saved Level Studio or Rule Lab game with film in this project.',409);
const large=()=>new StudioError('Use up to five minutes of distinct clips and 256 MiB of converted video. The browser download is still available.',413);
const unreadable=target=>new StudioError(`Use a readable MP4 or WebM with one picture track up to 4096 by 2160 pixels. Check that Studio has FFmpeg with ${target.support} support.`,409);

function exitCue({kind,label,anchor,sound},sounds){
  if(typeof label!=='string'||!label.trim()||label.length>120)throw invalid();
  if(kind==='landmark'&&returnAnchors.includes(anchor))return {kind,label,anchor};
  if(kind!=='sound'||!Object.hasOwn(returnSounds,sound))throw invalid();
  const file='return-'+sound+'.wav';
  sounds['godot/'+file]=storyWave(sound);
  return {kind,label,file};
}

// Read the actual saved caption timings. A newer Library take or recut must
// never change the text attached to an older playable scene.
function program(genre,cues,html){
  const allowed=new Set(levelFootage(genre==='quest'?'questroads':genre).map(([event])=>event));
  const text=html.match(/<script type="application\/json" id="gb-cinematic-tracks">([^<]*)<\/script>/u)?.[1];
  const tracks=text?JSON.parse(text):{};
  const sounds={};
  const films=cues.map(({event,file,scene,returnCue})=>{
    if(!allowed.delete(event))throw invalid();
    const film={event,file:file.replace(/\.[^.]+$/u,'.ogv')};
    if(scene?.captions){
      const rows=tracks[scene.captions.file];
      if(!Array.isArray(rows)||!rows.length)throw invalid();
      film.captions=rows.map(([start,end,line])=>{
        if(!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(end)||end<=start||typeof line!=='string')throw invalid();
        return [start,end,line];
      });
    }
    if(returnCue)film.returnCue=exitCue(returnCue,sounds);
    return film;
  });
  return {films,sounds};
}

// Each engine gets a desktop-friendly codec. Keep the saved originals,
// encode one local copy per file and bound both encoder time and disk usage.
async function transcode(input,output,budget,signal,target,precise=false){
  const badMedia=()=>unreadable(target);
  try{
    const source=await inspectMedia(input,{formatWhitelist:input.endsWith('.mp4')?'mov':'matroska,webm'});
    if(source.durationSeconds>budget.seconds+0.05)throw large();
    const pictures=source.streams.filter(s=>s.type==='video');
    const [picture]=pictures;
    if(pictures.length!==1||![picture.width,picture.height].every(v=>v>=32&&v<=4096)||
       picture.width*picture.height>4096*2160)throw badMedia();
    const audio=source.streams.some(s=>s.type==='audio');
    const rate=picture.frameRate??'';
    const [n,d]=rate.split('/').map(Number);
    const fps=/^\d{1,7}\/\d{1,7}$/u.test(rate)&&n/d>=10&&n/d<=30?rate:'30';
    const scale="scale=w='max(2,2*trunc(min(min(1280,iw*sar),720*dar)/2))':h='max(2,2*trunc(min(min(720,ih),1280/dar)/2))',setsar=1";
    const args=[
      '-hide_banner','-nostdin','-v','error','-xerror','-n','-filter_threads','2',
      '-protocol_whitelist','file','-format_whitelist',input.endsWith('.mp4')?'mov':'matroska,webm','-threads','2','-i',input,
      '-map','0:v:0','-map','0:a:0?','-map_metadata','-1','-map_chapters','-1','-sn','-dn',
      '-vf',scale,'-r',fps,...target.encoder,'-pix_fmt','yuv420p','-threads','2',
      '-c:a','libvorbis','-q:a','4','-ar','48000','-ac','2',
      '-fs',String(budget.bytes),'-t',String(budget.seconds+1),'-f',target.format,output
    ];
    const ffmpeg=process.env.GAMEBRAIN_FFMPEG??'ffmpeg';
    const options={windowsHide:true,signal,timeout:180000,maxBuffer:128*1024};
    const tolerance=precise ? .05 : .2;
    const encode=async intra=>{
      // Some Windows Theora encoders produce corrupt interframes with exit code
      // zero and a valid header. Read every packet before delivering a project.
      await run(ffmpeg,intra?[...args.slice(0,-1),'-g','1',output]:args,options);
      if((await stat(output)).size>=budget.bytes)throw large();
      try{
        const {stderr}=await run(ffmpeg,['-nostdin','-v','error','-xerror','-threads','2','-protocol_whitelist','file',
          '-format_whitelist',target.read,'-i',output,'-map','0:v:0','-map','0:a:0?','-f','null','-'],options);
        if(!stderr.trim()){
          // A still tail in Theora can lose all frames after the last
          // keyframe. Retry with all keyframes before accepting the timing.
          const copy=await inspectMedia(output,{formatWhitelist:target.read});
          if(!source.durationSeconds||Math.abs(copy.durationSeconds-source.durationSeconds)<=tolerance)return copy;
        }
      }catch(error){
        if(signal.aborted||error.killed)throw error;
      }
      if(intra||target!==theora)throw badMedia();
      await rm(output);
      return encode(true);
    };
    const movie=await encode(false);
    const {size}=await stat(output);
    const {durationSeconds,streams}=movie;
    if(durationSeconds>budget.seconds+0.1)throw large();
    if(!(durationSeconds>0)||!streams.some(s=>s.type==='video'&&s.codec===target.codec)||
      audio&&!streams.some(s=>s.type==='audio'&&s.codec==='vorbis')||
      source.durationSeconds&&Math.abs(durationSeconds-source.durationSeconds)>tolerance)throw badMedia();
    budget.seconds=Math.max(0,budget.seconds-durationSeconds);
    budget.bytes-=size;
    return size;
  }catch(error){
    if(error instanceof StudioError)throw error;
    if(error.code==='ENOENT')throw new StudioError('Install FFmpeg and ffprobe on the Studio host, then try again.',409);
    if(signal.aborted)throw new StudioError('Game and film download stopped.',409);
    throw badMedia();
  }
}

async function buildGame(store,p,build,id,ruleId,webBuilds,libraryFiles,recheck){
  const {clips,html,page}=await verifiedLevelMovie(store,p,build,webBuilds);
  const game=ruleId?store.workflows.ruleGames.open(p,ruleId).game:null;
  const take=game?null:await readyCourse(store,p,id,libraryFiles,recheck);
  const movie=program(game?.key??take.genre,build.cinematic.cues,html);
  return {
    prefix:'godot/',
    clips:[...clips],chunks:clip=>webBuilds.archiveChunks(build,clip),
    native:()=>game?ruleKit(game,null,movie):courseKit(take,null,movie),
    async send(response,scratch,signal,files,archiveChunks){
      const path=join(scratch,'index.html');
      await writeFile(path,page(),{flag:'wx',mode:0o600,signal});
      files.push({path:'index.html',version:{path,size:(await stat(path)).size}});
      recheck();
      if(game)return downloadRules(response,game,null,recheck,{...movie,files,archiveChunks});
      return downloadCourse(response,take,null,recheck,{...movie,files,archiveChunks});
    }
  };
}

async function buildPlayer(films,recheck,factory){
  const {events,assets,timestamp,chunks}=films;
  const {documents,prefix,filename}=await factory(events,films.decision);
  return {
    prefix,
    clips:[...assets.values()].filter(asset=>!asset.path.endsWith('.vtt')),chunks,
    send(response,scratch,signal,files,archiveChunks){
      return streamLibraryZip(response,{archiveChunks},{documents,filename,timestamp,files,recheck});
    }
  };
}

async function renderClips(kit,scratch,signal,target,recheck){
  const budget={seconds:300,bytes:256*1024*1024};
  const files=[];
  for(const clip of kit.clips){
    recheck();
    const file=clip.path.slice('gb-cinematics/'.length);
    const input=join(scratch,'source-'+file);
    const name=file.replace(/\.[^.]+$/u,target.extension);
    const path=join(scratch,name);
    await writeFile(input,kit.chunks(clip),{flag:'wx',mode:0o600,signal});
    recheck();
    const size=await transcode(input,path,budget,signal,target);
    await rm(input);
    files.push({path:kit.prefix+name,version:{path,size}});
  }
  recheck();
  return files;
}

// The caller owns a newly created empty stage. Convert directly into it,
// remove the originals and return only generated documents. Any failure
// unwinds the whole stage before the Godot worker can open it.
export async function stageGameFilms({store,webBuilds,libraryFiles},p,build,source,directory,signal=new AbortController().signal){
  const recheck=()=>{
    if(signal.aborted)throw new StudioError('Game and film build stopped.',409);
  };
  startEncoding(store);
  try{
    recheck();
    const kit=await buildGame(store,p,build,source.level,source.rule,webBuilds,libraryFiles,recheck);
    await renderClips(kit,directory,signal,theora,recheck);
    return await kit.native();
  }finally{encoding.delete(store);}
}

// Share one bounded local encoder across downloads and draft or worker builds.
const encoding=new WeakSet();
function startEncoding(store){
  if(encoding.has(store))throw new StudioError('Another film is converting. Try again when it finishes.',409);
  encoding.add(store);
}

export function createNativeFilmExport({store,webBuilds,libraryFiles,scratchRoot}){
  const serve=async (response,p,revision,format,check,selection)=>{
    const build=selection?null:store.revisionWebBuild(p,revision).build;
    const cut=build?.cinematic;
    const id=cut?.kind==='level'&&store.levels.sourceTake(p,cut.revisionId);
    const ruleId=cut?.kind==='level'&&!id&&store.workflows?.ruleGames?.source(p,cut.revisionId);
    const player=players.get(format);
    const target=player?.target??theora;
    if(!player&&(format!=='godot-film'||(!id&&!ruleId)))throw invalid();
    const controller=new AbortController();
    const {signal}=controller;
    const cancel=()=>controller.abort();
    const recheck=()=>{
      if(signal.aborted||response.destroyed)throw new StudioError('Game and film download stopped.',409);
      check();
    };
    startEncoding(store);
    let scratch;
    response.once('close',cancel);
    try{
      recheck();
      const kit=player?await buildPlayer(selection?await selection(recheck):
        await savedFilms(store,p,revision,webBuilds,recheck),recheck,player.factory):
        await buildGame(store,p,build,id,ruleId,webBuilds,libraryFiles,recheck);
      recheck();
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      scratch=await mkdtemp(join(scratchRoot,'level-film-'));
      const files=await renderClips(kit,scratch,signal,target,recheck);
      return await kit.send(response,scratch,signal,files,version=>createReadStream(version.path));
    }finally{
      response.off('close',cancel);
      encoding.delete(store);
      if(scratch)await rm(scratch,{recursive:true,force:true,maxRetries:4});
    }
  };
  // Templates contain no project data. The browser adds the words and
  // per-frame target masks after receiving the converted shots.
  serve.printTemplate=async engine=>{
    const player=players.get(engine+'-scenes');
    if(!player)throw invalid();
    const events=['Choice','Found','Passed'].map((event,i)=>({event,file:'clip-'+(i+1)+'.mp4'}));
    const {documents,prefix}=await player.factory(events,{printed:true,points:[]});
    return {documents,prefix,extension:player.target.extension};
  };
  serve.convertPrint=async(engine,input,work,signal)=>{
    const target=players.get(engine+'-scenes')?.target;
    if(!target)throw invalid();
    startEncoding(store);
    try{
      // Text-only outcomes share a silent backdrop. The native player
      // displays the author's words separately, including while paused.
      if(!input){
        input=join(work,'hold.mp4');
        await run(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',[
          '-nostdin','-v','error','-xerror','-n','-f','lavfi','-i','color=c=0x101c23:s=480x270:r=24:d=5',
          '-an','-c:v','libx264','-threads','2','-preset','veryfast','-pix_fmt','yuv420p',input
        ],{windowsHide:true,signal,timeout:15000,maxBuffer:65536});
      }
      const path=join(work,'scene'+target.extension);
      const size=await transcode(input,path,{seconds:7,bytes:48*1024*1024},signal,target,true);
      return {path,size,type:target===theora?'video/ogg':'video/webm'};
    }catch(error){
      if(error instanceof StudioError)throw error;
      throw unreadable(target);
    }finally{encoding.delete(store);}
  };
  return serve;
}
