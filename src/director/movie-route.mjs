import {StudioError} from '../studio-fields.mjs';
import {makeStoryMovie,movieReply} from '../story-lab/movie.mjs';
import {artwork} from '../motion/artwork.mjs';
import {checkClip} from '../manuscript/clip-print.mjs';
import {openingLimit} from './movie-store.mjs';

const ready=tools=>!!(tools.filmPrinter?.ready&&tools.libraryFiles&&tools.webBuilds);
export function moviePanel(p,link,tools){
  const movies=tools.store.directorMovies;
  const available=ready(tools);
  return {available,limit:openingLimit,history:movies.history(p,link.id),
    media:available&&link.current&&link.frame<openingLimit?movies.media(p):[]};
}

async function checkSelection({assets,job},p,{libraryFiles,store},check){
  const reports=new Map();
  for(const item of assets){
    check();
    if(item.container)reports.set(item.id,await libraryFiles.checkFootage(item,0,true));
    else await artwork(store.motion,p,libraryFiles,item.id);
  }
  for(const {clip,start,end} of job.plan.shots){
    if(clip)checkClip(clip,reports.get(clip.id),end-start);
  }
}

export async function renderDirectorCut(p,id,tools){
  const {request,response,store,formData,reply,filmPrinter,webBuilds}=tools;
  if(!ready(tools))throw new StudioError('Enable local rendering, Library files and browser build storage on this host.',409);
  const {data,stamp}=await formData(request,10000,['data','stamp']);
  let selection;
  try{selection=JSON.parse(data);}catch{throw new StudioError('Choose the footage for this edit.');}
  const check=()=>{
    tools.check();
    if(response.destroyed)throw new StudioError('The connection closed. Open the frame again.',409);
  };
  check();
  const movies=store.directorMovies;
  const selected=movies.prepare(p,id,selection);
  const {existing,job,take,frame,assets}=selected;
  const player=revision=>'/studio/projects/'+p+'/revisions/'+revision+'/play';
  if(!stamp){
    try{
      if(!existing)await checkSelection(selected,p,tools,check);
      check();
      if(movies.prepare(p,id,selection).job.stamp!==job.stamp)throw new StudioError('Review the selected footage again.',409);
      return reply(response,{stamp:job.stamp,frames:job.plan.frames,...(existing&&{location:player(existing)})});
    }catch(error){
      if(!(error instanceof StudioError)||error.status!==409)throw error;
      check();
      return reply(response,{error:error.message},409);
    }
  }
  if(stamp!==job.stamp)throw new StudioError('Review this opening before making a movie.',409);
  return movieReply(tools,async()=>{
    if(existing)return player(existing);
    const opening={frame,assets,renderOpening:options=>filmPrinter.chapter({
      ...options,job,studio:store.motion,p,save:(file,report)=>{
        check();
        if(report.version!==1||report.status!=='verified'||!report.closed||report.stamp!==stamp||
            report.fps!==24||report.frames!==frame+1)throw new StudioError('Check the cut timing.',409);
        return options.save(file,report);
      }
    })};
    const revision=await makeStoryMovie({take,filmPrinter,webBuilds,opening,libraryFiles:tools.libraryFiles,
      check,save:build=>movies.save(p,id,selection,stamp,build)});
    return player(revision);
  });
}
