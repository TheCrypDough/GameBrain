import {createReadStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {ZipFile} from 'yazl';
import {StudioError} from '../studio-fields.mjs';
import {filmCaptions} from './film-times.mjs';
import {readPlayableFilm} from '../playable-film-teaser.mjs';
import {outcomePaths,selectedOutcome} from '../film-outcomes.mjs';
import {webBuildFingerprint} from '../web-build.mjs';
import {endingSide} from './endings.mjs';

const mismatch=()=>new StudioError('Open the original Story lab movie and select one ending.',409);
export function storyPrint(build){
  const film=build?.playableFilm;
  return film?.scenes===3&&Array.isArray(film.sourceRenders)&&film.sourceRenders.length===0&&
    typeof film.storyReview==='string'&&/^[0-9a-f]{64}$/u.test(film.storyReview);
}

// Only the lines shown on the selected journey travel in this optional
// sidecar. Keep native subtitle times on one clock across the cut.
export function pathText(first,last,{frames,first:lead,hold}){
  const shots=[];
  function shot(text,start,end){
    if(text?.fps!==24||!Array.isArray(text.cues)||text.cues[0]?.start!==0)throw mismatch();
    const lines=text.cues.slice();
    if(!start&&text.decision){
      // An imported opening has no printed dialogue until the decision.
      // Give the line the exact hold, or the last two seconds for a hard cut.
      if(lines.length!==1||lines[0].line||lines[0].clue)throw mismatch();
      lines[0]={...text.decision,start:hold?lead:Math.max(0,lead-48)};
    }
    for(const [i,cue] of lines.entries()){
      const until=lines[i+1]?.start??end-start;
      if(!Number.isSafeInteger(cue.start)||cue.start<0||!Number.isSafeInteger(until)||cue.start>=until||until>end-start)
        throw mismatch();
      if(![cue.line,cue.clue].every(s=>typeof s==='string'&&s.length<=800))throw mismatch();
      if(cue.line.trim()||cue.clue.trim())shots.push({start:start+cue.start,end:start+until,line:cue.line,clue:cue.clue});
    }
  }
  shot(first,0,lead+hold);
  shot(last,lead+hold,frames);
  if(!shots.length)throw mismatch();
  return filmCaptions({shots});
}

async function sendMovie(response,file,info,parts,side,zip){
  const text=zip&&pathText(parts[0].pictureText,parts[1].pictureText,info);
  response.setHeader('Cache-Control','private, no-store');
  response.setHeader('Content-Type',zip?'application/zip':'video/mp4');
  response.setHeader('Content-Disposition','attachment; filename="gamebrain-ending-'+side+(zip?'.zip':'.mp4')+'"');
  response.setHeader('X-Content-Type-Options','nosniff');
  if(!zip){
    response.setHeader('Content-Length',file.bytes);
    return pipeline(createReadStream(file.path),response);
  }
  const archive=new ZipFile();
  const date={mtime:new Date(1980,0,1),forceDosTimestamp:true};
  archive.on('error',error=>archive.outputStream.destroy(error));
  const clip=createReadStream(file.path);
  clip.once('error',error=>archive.outputStream.destroy(error));
  archive.addReadStream(clip,'Film.mp4',{...date,size:file.bytes,compress:false});
  archive.addBuffer(Buffer.from(text),'Film.vtt',date);
  const {frames,first,hold,width,height}=info;
  const guide=['# Ending '+side,'','Open Film.mp4 to watch the whole movie. To see the story text, load Film.vtt in a player that supports WebVTT.',
    'The optional track carries on-screen lines and clues. Check any speech and sound captions before release.','',
    width+' × '+height+' · 24 fps · '+frames+' frames · mono sound at 48 kHz.',
    'The opening runs from frame 0 through '+(first-1)+'. The hold lasts '+hold+' frames. The ending starts at frame '+(first+hold)+'.',''];
  archive.addBuffer(Buffer.from(guide.join('\n')),'Start here.md',date);
  try{
    archive.end();
    await pipeline(archive.outputStream,response);
  }finally{clip.destroy()}
}

export async function downloadEnding(p,revision,fields,{response,store,webBuilds,filmPrinter,check}){
  if(!filmPrinter?.ending)throw new StudioError('Enable local FFmpeg for this movie.',409);
  const {hold,route,manifest,format}=fields;
  if(!['mp4','zip'].includes(format)||!/^(0|[1-9]\d{0,2})$/u.test(hold)||Number(hold)>240)
    throw new StudioError('Choose MP4 or ZIP and a hold of 0 to 240 frames.');
  const controller=new AbortController();
  const cancel=()=>{if(!response.writableFinished)controller.abort()};
  const current=()=>{
    if(response.destroyed||controller.signal.aborted)throw new StudioError('Movie download stopped.',409);
    check();
  };
  response.once('close',cancel);
  try{
    current();
    const {build,paths}=await outcomePaths(store,webBuilds,p,revision);
    const {from,to,reference}=selectedOutcome(paths,route,manifest);
    const side=endingSide(reference);
    if(!storyPrint(build)||!side)throw mismatch();
    const film=await readPlayableFilm(build,webBuilds);
    const parts=[reference.fromId,reference.toId].map(id=>film.scenes.find(scene=>scene.id===id));
    if(film.opening!==parts[0].id||parts[1].choices.length)throw mismatch();
    const files=[from,to].map(scene=>build.files.find(file=>file.path===scene.clip&&file.sha256===scene.sha256));
    current();
    return await filmPrinter.ending({key:revision+'/ending',files,hold:Number(hold),build,webBuilds,check:current,
      signal:controller.signal,save:async(file,info)=>{
        current();
        if(webBuildFingerprint(store.revisionWebBuild(p,revision).build)!==manifest)throw mismatch();
        await sendMovie(response,file,info,parts,side,format==='zip');
      }});
  }finally{response.off('close',cancel)}
}
