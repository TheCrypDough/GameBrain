import {orderRequest,orderProjects} from './order.mjs';
import {crewPair,crewProjects} from './crew.mjs';
import {readReturn,originMarker,compareReturn} from './return.mjs';
import {defaultEditRate,editClock,trackWarning} from '../joins/timing.mjs';
import { StudioError } from '../studio-fields.mjs';
import {replaceSubtitles} from './caption-copy.mjs';
import {captionText,parseCaptions,verifyCaptions} from '../captions.mjs';
import { timelineKey } from '../film-feedback.mjs';
import {deliver} from './delivery.mjs';
import { assembleCut, cutPlan, sourceFrames, sourceList } from './project.mjs';

const stale=()=>new StudioError('The cut or source selection changed. Reopen the cut to review the current version.',409);
const invalid=()=>new StudioError('Choose a frame rate and tracks from the Bloodshot review.');
const rate=value=>{
  if(value!=='24'&&value!=='30')throw invalid();
  return Number(value);
};
const stamp=data=>timelineKey({...data,format:data.cut.format});

// Check the current pins again after inspecting the files. Never accept a
// filename, asset identifier or source path from a download request.
function sourcesFor(store,p,recipe){
  const include=[...recipe.clips,...(recipe.narration?[recipe.narration]:[]),...recipe.audioCues];
  const pinned=new Set(store.library.projectAssets(p).map(v=>v.version_id));
  return sourceList(include.map(row=>{
    if(!pinned.has(row.version_id))throw new StudioError('Pin every original version to this project before exporting.',409);
    const version=store.library.version(row.asset_id,row.version_id);
    if(version.sha256!==row.sha256||version.size!==row.size)throw stale();
    return version;
  }));
}

async function measure(libraryFiles,sources,recipe,fps,check){
  for(const entry of sources.values()){
    check();
    const {version}=entry;
    const video=version.preview.startsWith('video/');
    const end=Math.max(0,...recipe.clips.filter(c=>c.version_id===version.id).map(c=>c.end_ms));
    const info=video?await libraryFiles.checkFootage(version,end,true):await libraryFiles.inspectAudio(version);
    const stream=info.streams.find(t=>t.type===(video?'video':'audio'));
    const seconds=stream?.durationSeconds??info.durationSeconds;
    if(!stream||!Number.isFinite(seconds)||seconds<=0)throw new StudioError('Check the length of '+entry.key+' with local ffprobe.',409);
    entry.hasAudio=info.streams.some(t=>t.type==='audio');
    const full=Math.floor((seconds+.00000051)*fps);
    entry.frames=version.preview==='video/mp4'?sourceFrames(stream,seconds,fps):full;
    if(entry.frames>full)entry.clock={streams:info.streams,rate:fps};
  }
}

// Offer the saved camera only for a verified movie in this project. A
// different pin of the same bytes has no claim on the original room.
function attachCameras(store,p,clips,timeline){
  const known=new Map();
  for(const [i,{version_id:pin}] of clips.entries()){
    if(!known.has(pin)){
      let movie;
      try{movie=store.roomMovies.byPin(p,pin);}
      catch(error){
        if(!(error instanceof StudioError))throw error;
        // A broken room receipt should not hide an otherwise editable cut.
      }
      if(movie){
        const {id,key,layout,frames,version}=movie;
        known.set(pin,{id,key,layout,frames,version});
      }else known.set(pin,null);
    }
    if(known.get(pin))timeline[i].room=known.get(pin);
  }
}

export async function serveBloodshot(p,id,{store,request,response,query,page,render,reply,printer,libraryFiles,playableClip,cameraFit,check,formData}){
  if(!libraryFiles)throw new StudioError('Open this cut on the Studio host with the Library connected.',409);
  response.setHeader('Cache-Control','private, no-store');
  const read=()=>store.content.details(p,id);
  if(request.method==='GET'){
    const picker=query.size===1&&query.get('rooms')==='1'&&request.headers.accept==='application/json';
    if(query.size&&!picker&&!(query.size===1&&query.has('rate')))throw invalid();
    const saved=read();
    if(!saved.clips.length)throw new StudioError('Add a shot to the cut first.',409);
    if(picker){
      if(!printer||!cameraFit)throw invalid();
      check();
      return reply(response,{rooms:store.library.places.rooms.cameraRooms(p)});
    }
    const fps=query.has('rate')?rate(query.get('rate')):defaultEditRate(saved.clips,saved.sourceFrameRate);
    const plan=cutPlan({...saved,format:saved.cut.format},fps);
    attachCameras(store,p,saved.clips,plan.timeline);
    const rooms=!!(printer&&cameraFit&&plan.frames>1);
    return page(response,render(p,saved,plan,stamp(saved),!!printer,rooms));
  }
  if(request.method!=='POST')throw new StudioError('Open the Bloodshot review to export.',405);
  if(query.size===1&&['source','copy'].includes(query.get('subtitles'))){
    const save=query.get('subtitles')==='copy';
    const fields=await formData(request,save?224*1024:256,
      ['stamp','rate',...(save?['first','until','lines','title','label','language','request']:[])]);
    check();
    const fps=rate(fields.rate),source=read();
    if(stamp(source)!==fields.stamp)throw stale();
    const recipe=store.content.recipe(p,id);
    const {frames,time:duration}=editClock(recipe.clips,fps);
    const track=recipe.captions;
    const view={frames,duration,cues:track?.cues??[]};
    if(!save)return reply(response,{...view,label:track?.label??'Subtitles',language:track?.language??'und',
      title:('Subtitles · '+recipe.title).slice(0,100).toWellFormed()});
    const valid=/^(0|[1-9]\d{0,5})$/u;
    if(!valid.test(fields.first)||!valid.test(fields.until))throw invalid();
    const first=Number(fields.first),until=Number(fields.until);
    let lines;
    try{lines=JSON.parse(fields.lines);}catch{throw invalid();}
    let updated;
    try{updated=replaceSubtitles(view,{first,until,fps,lines});}
    catch(error){throw new StudioError(error.message);}
    const captions=parseCaptions({label:fields.label,language:fields.language,cues:captionText(updated.next)});
    verifyCaptions(captions,duration);
    const all={...recipe,audioCues:recipe.audioCues??[]};
    const sources=sourcesFor(store,p,all);
    for(const {version} of sources.values()){
      await libraryFiles.verify(version);
      check();
    }
    sourcesFor(store,p,all);
    const next=store.content.joins.saveSubtitles(p,id,{stamp:fields.stamp,request:fields.request,title:fields.title,
      rate:fps,first,until,captions,count:lines.length});
    return reply(response,{id:next});
  }
  if(query.size===1&&query.get('lettering')==='1'){
    const fields=await formData(request,256,['stamp']);
    check();
    const saved=read();
    if(stamp(saved)!==fields.stamp)throw stale();
    if(!saved.captions)throw new StudioError('Save a caption track on this cut first.',409);
    return reply(response,{cues:saved.captions.cues.map(({start,end,text})=>({start,end,text}))});
  }
  const mode=query.get('return'),crew=query.get('crew'),order=query.get('order');
  if(query.size&&(query.size!==1||!['preview','save'].includes(mode)&&!['pack','a','b'].includes(crew??order)))throw invalid();
  const saving=mode==='save';
  const selection=order?await formData(request,1024,['subject','choice','tracks']):null;
  const fields=order?orderRequest(store,p,id,selection):crew?await formData(request,1024,['stamp','rate','rehearsal','discussion','choice']):
    mode?await formData(request,224*1024,['stamp','project',...(saving?['request','review','title','tracks']:[])]):
    await formData(request,32*1024,['stamp','rate'],['audio','captions','first','until','cues','cueAt','balance','mixPack','mark','follow','keep','frameA','frameB','gradeFrame','light','warmth','gradeVersion','treatment','pinTrial','trialTitle']);
  const assertCurrent=()=>{
    check();
    const state=read();
    if(stamp(state)!==fields.stamp)throw stale();
    return state;
  };
  const state=assertCurrent();
  if(fields.treatment!==undefined&&(fields.gradeVersion===undefined||fields.treatment!=='full'))throw invalid();
  if(fields.gradeVersion!==undefined){
    if(fields.gradeFrame===undefined||fields.light!==undefined||fields.warmth!==undefined||
       !/^[a-f0-9-]{36}$/u.test(fields.gradeVersion))throw invalid();
    // Only an immutable version in this project can supply a display grade.
    fields.saved=store.looks.color(p,fields.gradeVersion);
  }
  const choice=crew?crewPair(store,p,id,fields):null;
  const incoming=mode?readReturn(fields.project,fields.stamp):null;
  const fps=incoming?.rate??rate(fields.rate);
  const audio=incoming?.audio??(fields.audio==='include');
  const captions=incoming?.captions??(fields.captions==='include');
  const hasAudio=!!state.narration||state.audioCues.length>0;
  if(audio&&!hasAudio||captions&&!state.captions||fields.audio!==undefined&&!audio||
     fields.captions!==undefined&&!captions||saving&&!['keep','omit'].includes(fields.tracks))throw invalid();
  const recipe=store.content.recipe(p,id,{pictureOnly:!audio,includeNarration:audio});
  const whole={...recipe,format:state.cut.format,audioCues:audio?recipe.audioCues??[]:[]};
  if(captions)verifyCaptions(state.captions,recipe.clips.reduce((sum,c)=>sum+c.end_ms-c.start_ms,0));
  const sources=sourcesFor(store,p,whole);
  await measure(libraryFiles,sources,whole,fps,check);
  const marker=originMarker(fields.stamp,fps,audio,captions);
  const kit=assembleCut(whole,fps,sources,captions?state.captions:null,marker);
  const recheck=()=>{
    assertCurrent();
    if(crew)crewPair(store,p,id,fields);
    if(order)orderRequest(store,p,id,selection);
    sourcesFor(store,p,whole);
  };
  if(crew){
    const variants=crewProjects(kit,whole,sources,choice,marker);
    if(crew!=='pack'){
      const variant=variants[crew==='a'?0:1];
      return deliver(response,libraryFiles,variant.kit,variant.fields,recheck,printer);
    }
  }
  if(order){
    const job=orderProjects(kit,whole,sources,marker,fields,order);
    return deliver(response,libraryFiles,job.kit,job.fields,recheck,printer);
  }
  if(!mode)return deliver(response,libraryFiles,kit,fields,recheck,printer,store.library.playable,p,
    {kind:'cut',id,stamp:fields.stamp,sound:audio?'mix':'silent'},{library:store.library,canDirect:!!playableClip});
  recheck();
  const proposal=compareReturn(incoming.doc,kit.project,whole,sources);
  const {frames,rate:returnedRate,review,changes,time}=proposal;
  const tracks=!!(hasAudio||state.captions);
  const warning=trackWarning({captionEnd:Math.max(0,...(state.captions?.cues??[]).map(c=>c.end)),
    cueEnd:Math.max(0,...state.audioCues.map(c=>c.at_ms+c.end_ms-c.start_ms))},time);
  if(!saving){
    const original=kit.project.clips.filter(c=>c.track===0).map(({at,in:first,duration},position)=>({position,at,in:first,duration}));
    const proposed=original.map(c=>changes.find(row=>row.position===c.position)?.after??c)
      .map((shot,position)=>({...shot,position})).sort((a,b)=>a.at-b.at);
    return reply(response,{review,frames,rate:returnedRate,changes,tracks,warning,timelines:[original,proposed]});
  }
  if(fields.review!==review)throw stale();
  const copyTracks=fields.tracks==='keep';
  if(copyTracks){
    if(!tracks||warning)throw new StudioError(warning||'There are no extra tracks to copy.',409);
    if(!audio&&hasAudio){
      const all=store.content.recipe(p,id);
      const extra=sourcesFor(store,p,{...all,audioCues:all.audioCues??[]});
      for(const {version} of extra.values())if(!sources.has(version.id))await libraryFiles.verify(version);
    }
  }
  recheck();
  const next=store.content.joins.saveReturn(p,id,{...proposal,stamp:fields.stamp,copyTracks,
    title:fields.title,request:fields.request});
  return reply(response,{id:next});
}
