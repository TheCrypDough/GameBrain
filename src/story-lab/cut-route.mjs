import {StudioError} from '../studio-fields.mjs';
import {makeStoryMovie,movieReply} from './movie.mjs';
import {comparisonFrame} from './cut-review.mjs';

const names=['board','version','review','frame'];
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
function recipe(fields){
  const {board,version,review,frame}=fields;
  if(![board,version,review].every(v=>uuid.test(v))||!/^(?:0|[1-9]\d{0,3})$/u.test(frame))
    throw new StudioError('Open the cut from the selected movie and game.');
  return {board,version,review,frame:Number(frame)};
}

// The review page and the final save use the same four pins. Reopening
// a saved cut must never silently pick a different movie or approval.
export async function serveCut(p,id,tools){
  const {store,request,response,query,formData,check,redirect,page,render,filmPrinter,libraryFiles,webBuilds}=tools;
  const {storyMovies:movies,storyLab:lab}=store;
  const root='/studio/projects/'+p;
  const get=request.method==='GET';
  if(!get&&request.method!=='POST')throw new StudioError('Method not allowed.',405);
  const expected=names.length+Number(query.has('discussion'));
  if(get?query.size!==expected||!names.every(k=>query.has(k)):query.size)
    throw new StudioError('Check the movie, game and final frame.');
  const cut=recipe(get?Object.fromEntries(query):await formData(request,512,names));
  const {review}=cut;
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The client disconnected. Open the cut again.',409);
    return lab.approved(p,id,review);
  }
  const take=current();
  const opening=movies.opening(p,id,review,cut);
  const saved=movies.find(p,id,review,cut);
  const available=!!(filmPrinter?.ready&&filmPrinter.opening&&webBuilds&&libraryFiles);
  const play=revision=>root+'/revisions/'+revision+'/play';
  if(get){
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; media-src 'self'; connect-src 'self'");
    const discussion=movies.discussion(p,take,cut,query.get('discussion'));
    const trial=movies.opening(p,id,review,{...cut,frame:comparisonFrame(cut.frame,opening.frames)});
    return page(response,render({root,projectId:p,take,cut,opening,trial,available,saved,discussion,history:movies.history(p,id,review,cut)}));
  }
  if(saved)return movieReply(tools,async()=>play(saved));
  if(!available)throw new StudioError('Enable local rendering and browser builds on this host.',409);
  return movieReply(tools,async()=>{
    await libraryFiles.verify(opening.asset);
    const revision=await makeStoryMovie({take,filmPrinter,libraryFiles,webBuilds,opening,check:current,
      save:build=>movies.save(p,id,review,build,cut)});
    current();
    return play(revision);
  });
}
