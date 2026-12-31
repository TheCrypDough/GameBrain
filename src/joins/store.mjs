import {recutStore} from '../assembly/recut-store.mjs';
import {prepare,editorialDiscussion,priorTimings} from './review.mjs';
import {randomUUID} from 'node:crypto';
import {timelineKey} from '../film-feedback.mjs';
import {verifyCaptions} from '../captions.mjs';
import {StudioError,required} from '../studio-fields.mjs';
import {defaultEditRate,trimmed,trackWarning} from './timing.mjs';

export const joinSchema=`
  CREATE TABLE IF NOT EXISTS cut_trim (
    request TEXT PRIMARY KEY, source TEXT NOT NULL REFERENCES content_cut(id),
    cut TEXT NOT NULL UNIQUE REFERENCES content_cut(id), stamp TEXT NOT NULL,
    settings TEXT NOT NULL CHECK(json_valid(settings)), original TEXT NOT NULL CHECK(json_valid(original))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS cut_trim_source ON cut_trim(source);
  PRAGMA user_version=246;
`;

function check(ok,text='Review the clips and choose a trim again.',status=400){
  if(!ok)throw new StudioError(text,status);
}
const sameProject=`FROM cut_trim t JOIN content_cut s ON s.id=t.source
  JOIN content_cut c ON c.id=t.cut AND c.project_id=s.project_id WHERE s.project_id=?`;

export function trimLinks(db,p,id){
  const parent=db.prepare('SELECT s.id,s.title,t.settings '+sameProject+' AND c.id=?').get(p,id);
  const children=db.prepare('SELECT c.id,c.title '+sameProject+' AND s.id=? ORDER BY t.rowid DESC').all(p,id);
  const rehearsals=priorTimings(db,p,id);
  if(!parent&&!children.length&&!rehearsals.length)return;
  if(parent)parent.settings=JSON.parse(parent.settings);
  return {parent,children,rehearsals};
}

export function joinStore(db,write,{cut,clips,captions,audioCues,narration,copyTimeline,sourceFrameRate,footage,maxSourceBytes,maxDuration}){
  function read(p,id){
    const {title,format}=cut(p,id);
    const data={format,clips:clips(id),captions:captions(id),audioCues:audioCues(id),narration:narration(id)};
    check(data.clips.length>=2,'Add at least two clips to this cut.',409);
    const pinned=db.prepare(footage);
    check(data.clips.every(c=>pinned.get(p,c.version_id)?.sha256===c.sha256),
      'Pin every video in this project again to compare the shots.',409);
    const tracks={
      voice:!!data.narration,cues:data.audioCues.length,captions:data.captions?.cues.length??0,
      cueEnd:Math.max(0,...data.audioCues.map(s=>s.at_ms+s.end_ms-s.start_ms)),
      captionEnd:data.captions?.cues.reduce((end,c)=>Math.max(end,c.end),0)??0
    };
    const stamp=timelineKey(data);
    // A rehearsal on this exact timeline can predate grid detection.
    // Keep its clock and its crew's frame numbers until the edit changes.
    const prior=db.prepare(`SELECT settings->>'$.rate' AS rate FROM cut_rehearsal
      WHERE source=? AND stamp=? ORDER BY number DESC LIMIT 1`).get(id,stamp);
    const rate=prior?.rate??defaultEditRate(data.clips,sourceFrameRate(p,id));
    return {title,rate,data,stamp,tracks};
  }
  function open(p,id,practice=null,token=null){
    const review=practice===null?null:editorialDiscussion(db,p,id,practice,token);
    const history=priorTimings(db,p,id);
    let live;
    try{live=read(p,id);}
    catch(error){
      if(!review||!(error instanceof StudioError)||error.status!==409)throw error;
      return {review,history,historical:true,warning:error.message};
    }
    const {title,rate,data,stamp,tracks}=live;
    if(review&&(review.item.stamp!==stamp||review.item.rate!==rate))
      return {review,history,historical:true,warning:'The source timeline changed. These suggestions belong to the earlier edit.'};
    return {request:randomUUID(),rehearsalId:randomUUID(),title,rate,stamp,tracks,format:data.format,maxDuration,history,review,
      clips:data.clips.map(({title,label,asset_id,version_id,start_ms,end_ms})=>
        ({title,label,asset_id,version_id,start_ms,end_ms}))};
  }
  function save(p,id,input,rehearsal){
    check(input&&Object.keys(input).sort().join(' ')==='copyTracks rate request stamp title trims');
    const {request,stamp,rate,trims,copyTracks}=input;
    check(typeof request==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(request)&&
      typeof stamp==='string'&&/^[0-9a-f]{64}$/u.test(stamp)&&[24,30].includes(rate)&&typeof copyTracks==='boolean');
    const title=required(input.title,'Edit title',100);
    check(title.isWellFormed()&&!/[\p{Cc}\u2028\u2029]/u.test(title));
    const settings=JSON.stringify({trims,rate,copyTracks,title,rehearsal});
    return write(()=>{
      const prior=db.prepare(`SELECT t.*,s.project_id FROM cut_trim t
        JOIN content_cut s ON s.id=t.source WHERE t.request=?`).get(request);
      if(prior){
        check(prior.project_id===p&&prior.source===id&&prior.stamp===stamp&&prior.settings===settings,
          'Open this cut again to make a different edit.',409);
        return prior.cut;
      }
      const live=read(p,id);
      check(live.stamp===stamp&&rate===live.rate,'Your timeline changed. Reopen the cut to compare the new clips.',409);
      const {data,tracks}=live,plan=trimmed(data.clips,trims,rate);
      check(plan&&trims.some(([a,b])=>a||b),'Trim at least one side. Keep 0.1 seconds or more in each clip.');
      check(plan.time<=maxDuration,'Keep the edit within 20 minutes.');
      const recipe={title,format:data.format,clips:plan.shots};
      if(copyTracks){
        const warning=trackWarning(tracks,plan.time);
        check(!warning,warning,409);
        recipe.audioCues=data.audioCues;
        recipe.narration=data.narration;
        if(data.captions)verifyCaptions(data.captions,plan.time);
      }
      const sources=[...plan.shots,...(recipe.audioCues??[]),...(recipe.narration?[recipe.narration]:[])];
      const bytes=new Map(sources.map(s=>[s.version_id,s.size]));
      check([...bytes.values()].reduce((a,b)=>a+b,0)<=maxSourceBytes,'The source versions exceed 512 MiB.');
      const track=copyTracks&&data.captions?JSON.stringify(data.captions):null;
      const next=copyTimeline(p,recipe,track,undefined,title);
      const original=data.clips.map(({id,version_id,start_ms,end_ms})=>({id,version_id,start_ms,end_ms}));
      db.prepare('INSERT INTO cut_trim VALUES (?,?,?,?,?,?)').run(request,id,next,stamp,settings,JSON.stringify(original));
      return next;
    });
  }
  function toCut(p,id,input){
    if(!input||!Object.hasOwn(input,'rehearsal'))return save(p,id,input);
    const {rehearsal,...choice}=input;
    const {item}=editorialDiscussion(db,p,id,rehearsal,null);
    check(item.rate===choice.rate&&item.stamp===choice.stamp,'Use the rehearsal with the timeline it came from.',409);
    return save(p,id,choice,rehearsal);
  }
  // Bloodshot proposals share the trim history and copy transaction.
  // No external filename, title or object is passed to copyTimeline.
  function saveReturn(p,id,{stamp,rate,request,review,title:label,copyTracks,changes,shots}){
    check(typeof request==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(request));
    const title=required(label,'Edit title',100);
    check(title.isWellFormed()&&!/[\p{Cc}\u2028\u2029]/u.test(title));
    const settings=JSON.stringify({rate,title,copyTracks,bloodshot:changes,review});
    return write(()=>{
      const prior=db.prepare('SELECT source,cut,stamp,settings FROM cut_trim WHERE request=?').get(request);
      if(prior){
        cut(p,id);
        check(prior.source===id&&prior.stamp===stamp&&prior.settings===settings,
          'This return already created a different edit. Open the source cut again.',409);
        return prior.cut;
      }
      const source=cut(p,id);
      const data={format:source.format,clips:clips(id),narration:narration(id),audioCues:audioCues(id),captions:captions(id)};
      check(timelineKey(data)===stamp,'The original has changed. Check the new timeline first.',409);
      const lookup=new Map(data.clips.map(s=>[s.id,s]));
      const nextClips=shots.map(({id,start_ms,end_ms})=>{
        const shot=lookup.get(id);
        check(shot&&Number.isSafeInteger(start_ms)&&Number.isSafeInteger(end_ms)&&start_ms>=0&&
          end_ms<=3600000&&end_ms-start_ms>=100);
        lookup.delete(id);
        return {...shot,start_ms,end_ms};
      });
      const time=nextClips.reduce((n,s)=>n+s.end_ms-s.start_ms,0);
      check(!lookup.size&&nextClips.length&&time<=maxDuration);
      const recipe={format:source.format,clips:nextClips};
      if(copyTracks){
        check(data.audioCues.every(c=>c.at_ms+c.end_ms-c.start_ms<=time),'A sound cue runs beyond the new cut.',409);
        if(data.captions)verifyCaptions(data.captions,time);
        recipe.audioCues=data.audioCues;
        recipe.narration=data.narration;
      }
      const track=copyTracks&&data.captions?JSON.stringify(data.captions):null;
      const next=copyTimeline(p,recipe,track,undefined,title);
      const original=data.clips.map(({id,version_id,start_ms,end_ms})=>({id,version_id,start_ms,end_ms}));
      db.prepare('INSERT INTO cut_trim VALUES (?,?,?,?,?,?)').run(request,id,next,stamp,settings,JSON.stringify(original));
      return next;
    });
  }
  // A caption edit has the same picture and saved mix as its source.
  // Re-read both under the same lock as the new cut and history link.
  function saveSubtitles(p,id,{stamp,rate,first,until,request,title:label,captions:track,count}){
    check(typeof request==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(request));
    const title=required(label,'Edit title',100);
    check(title.isWellFormed()&&!/[\p{Cc}\u2028\u2029]/u.test(title));
    const subtitles={first,until,count,track:track.sha256,label:track.label,language:track.language};
    const settings=JSON.stringify({rate,title,copyTracks:true,subtitles});
    return write(()=>{
      const source=cut(p,id);
      const prior=db.prepare('SELECT source,cut,stamp,settings FROM cut_trim WHERE request=?').get(request);
      if(prior){
        check(prior.source===id&&prior.stamp===stamp&&prior.settings===settings,
          'This request already created a different edit. Review the subtitles again.',409);
        return prior.cut;
      }
      const data={format:source.format,clips:clips(id),narration:narration(id),audioCues:audioCues(id),captions:captions(id)};
      check(timelineKey(data)===stamp,'The original has changed. Review the new timeline first.',409);
      const duration=data.clips.reduce((n,c)=>n+c.end_ms-c.start_ms,0);
      check(duration>0&&duration<=maxDuration);
      verifyCaptions(track,duration);
      const next=copyTimeline(p,data,JSON.stringify(track),undefined,title);
      const original=data.clips.map(({id,version_id,start_ms,end_ms})=>({id,version_id,start_ms,end_ms}));
      db.prepare('INSERT INTO cut_trim VALUES (?,?,?,?,?,?)').run(request,id,next,stamp,settings,JSON.stringify(original));
      return next;
    });
  }
  return {open,save:toCut,saveReturn,saveSubtitles,recut:recutStore(db,write,{read,copyTimeline,maxDuration,maxSourceBytes}),prepare:(p,id,body)=>prepare(db,write,read,p,id,body),
    discussion:(p,id,practice,token)=>editorialDiscussion(db,p,id,practice,token)};
}
