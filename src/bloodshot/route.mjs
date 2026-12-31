import { StudioError } from '../studio-fields.mjs';
import {verifyCaptions} from '../captions.mjs';
import { timelineKey } from '../film-feedback.mjs';
import { streamLibraryZip } from '../library-zip.mjs';
import { assembleCut, cutPlan, sourceList } from './project.mjs';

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
    // ffprobe reports seconds to six decimal places. Recover an exact
    // boundary, then count only complete source frames.
    entry.frames=Math.floor((seconds+0.00000051)*fps);
  }
}

export async function serveBloodshot(p,id,{store,request,response,query,page,render,libraryFiles,check,formData}){
  if(!libraryFiles)throw new StudioError('Open this cut on the Studio host with the Library connected.',409);
  response.setHeader('Cache-Control','private, no-store');
  const read=()=>store.content.details(p,id);
  if(request.method==='GET'){
    if(query.size&&!(query.size===1&&query.has('rate')))throw invalid();
    const saved=read();
    if(!saved.clips.length)throw new StudioError('Add a shot to the cut first.',409);
    const fps=query.has('rate')?rate(query.get('rate')):saved.sourceFrameRate??30;
    const plan=cutPlan({...saved,format:saved.cut.format},fps);
    return page(response,render(p,saved,plan,stamp(saved)));
  }
  if(request.method!=='POST')throw new StudioError('Open the Bloodshot review to export.',405);
  if(query.size)throw invalid();
  const fields=await formData(request,512,['stamp','rate'],['audio','captions']);
  const fps=rate(fields.rate);
  const assertCurrent=()=>{
    check();
    const state=read();
    if(stamp(state)!==fields.stamp)throw stale();
    return state;
  };
  const state=assertCurrent();
  if(fields.audio!==undefined&&(fields.audio!=='include'||!state.narration&&!state.audioCues.length)||
    fields.captions!==undefined&&(fields.captions!=='include'||!state.captions))throw invalid();
  const recipe=store.content.recipe(p,id,{pictureOnly:!fields.audio,includeNarration:!!fields.audio});
  const whole={...recipe,format:state.cut.format,audioCues:fields.audio?recipe.audioCues??[]:[]};
  if(fields.captions)verifyCaptions(state.captions,recipe.clips.reduce((sum,c)=>sum+c.end_ms-c.start_ms,0));
  const sources=sourcesFor(store,p,whole);
  await measure(libraryFiles,sources,whole,fps,check);
  const kit=assembleCut(whole,fps,sources,fields.captions?state.captions:null);
  return streamLibraryZip(response,libraryFiles,{...kit,recheck(){
    assertCurrent();
    sourcesFor(store,p,whole);
  }});
}
