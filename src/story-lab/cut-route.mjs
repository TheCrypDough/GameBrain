import {blockChoice} from './film-choice.mjs';
import {spotFields,splitPlaces,picturePoints} from './places.mjs';
import {StudioError} from '../studio-fields.mjs';
import {makeStoryMovie,movieReply,rehearseFilms} from './movie.mjs';
import {endingKeys,endingIds,endingSide,filmSelection} from './endings.mjs';
import {filmNote,filmObservation,outcomePaths,recordedOutcome} from '../film-outcomes.mjs';
import {directEnding} from './short.mjs';
import {cueTest,compareCues} from './ending-sound.mjs';
import {comparisonFrame} from './cut-review.mjs';

const names=['board','version','review','frame'];
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const frameNumber=/^(?:0|[1-9]\d{0,3})$/u;
function recipe(fields){
  const {board,version,review,frame}=fields;
  if(![board,version,review].every(v=>uuid.test(v))||!frameNumber.test(frame))
    throw new StudioError('Open the cut from the selected movie and game.');
  return {board,version,review,frame:Number(frame),...filmSelection(fields),...spotFields(fields.spots)};
}

// Keep the working reference in private navigation only. A writer can
// finish a scene even if the movie goes offline before the author review.
export function openingMark(mark,allowPair=true){
  const [board,version,frame,...parts]=mark.split('.');
  const {pair:extra,...layout}=splitPlaces(parts);
  if(parts.length&&(!allowPair||extra.length!==2)||!uuid.test(board)||!uuid.test(version)||!frameNumber.test(frame))
    throw new StudioError('Choose a rehearsal and a whole frame.');
  const pair=extra.length?filmSelection({version,endingA:extra[0],endingB:extra[1]}):{};
  return {board,version,frame:Number(frame),...pair,...layout};
}

export function serveScreen(p,id,{store,request,response,query,page,render}){
  if(request.method!=='GET')throw new StudioError('Method not allowed.',405);
  const names=['board','version','frame',...endingKeys];
  if(query.size!==names.length+Number(query.has('spots'))||!names.every(key=>query.has(key)))
    throw new StudioError('Choose a film and both endings.');
  const fields=Object.fromEntries(query);
  const {board,version,frame}=fields;
  if(![board,version].every(v=>uuid.test(v))||!frameNumber.test(frame))
    throw new StudioError('Check the opening frame.');
  const cut={board,version,frame:Number(frame),...filmSelection(fields),...spotFields(fields.spots)};
  const take=store.storyLab.open(p,id);
  if(take.passage!==null||take.latest!==id||take.status==='source-changed')
    throw new StudioError('Choose the current independent take.',409);
  const approved=store.storyLab.currentApproval(take,take.reviews[0]?.id);
  const opening=store.chapterReels.opening(p,null,cut,approved?id:undefined);
  const film=rehearseFilms(take,opening);
  if(cut.spots)film.scenes[0].points=picturePoints(cut.spots);
  const mark=[board,version,frame,...endingIds(cut)].join('.');
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; media-src 'self'");
  const selected=[version,...endingIds(cut)];
  const films=store.chapterReels.endingChoices(p,'');
  const prints=selected.map(id=>films.find(f=>f.id===id));
  if(!prints.every(Boolean))throw new StudioError('Open the three pinned films again.',409);
  return page(response,render({screen:{p,take,film,mark,spots:cut.spots,prints,format:opening.format}}));
}

export function referenceFilm(store,p,mark,take){
  const cut=openingMark(mark,!!take);
  if(take?.passage)throw new StudioError('Review adaptations from the approved passage.',409);
  let opening;
  try{
    opening=store.chapterReels.opening(p,null,cut);
    if(opening.endings&&cut.frame!==opening.frames-1)
      throw new StudioError('Check the complete film.',409);
  }catch(error){
    if(!take||!(error instanceof StudioError))throw error;
    return {missing:true,mark};
  }
  const board=store.storyboards.get(p,cut.board,1);
  const {shot,offset,assetId,asset,frames,sound}=opening;
  const films=take&&cut.frame===frames-1?store.chapterReels.endingChoices(p,cut.version):[];
  return {mark,cut,shot,offset,frames,sound,films,title:board.title,
    home:'/studio/projects/'+p+'/content/storyboards/'+cut.board+'/1/reel?print='+cut.version+'#film',
    media:'/studio/library/assets/'+assetId+'/versions/'+asset.id+'/preview',
    directions:board.shots.slice(0,shot).map((s,i)=>({title:'Shot '+(i+1)+' · '+s.title,body:s.picture})).reverse()};
}

// Carry a private direction to the desk, outside the editable storyboard and
// the film crew's brief. A different timer, approval or frame is another review.
async function endingFeedback(p,tools,id,cut,side,noteId){
  const {store,webBuilds}=tools;
  const revision=store.storyMovies.find(p,id,cut.review,cut);
  if(!revision||!uuid.test(noteId))throw new StudioError('Choose a note on this saved movie.',404);
  const note=filmNote(store,p,noteId,revision);
  const {paths}=await outcomePaths(store,webBuilds,p,revision);
  const {reference}=recordedOutcome(paths,note.filmOutcome);
  if(endingSide(reference)!==side)throw new StudioError('Review the same ending as the note.',409);
  let original;
  if(cut.endingA){
    const version=side==='A'?cut.endingA:cut.endingB;
    const reel=store.chapterReels.endingChoices(p,cut.version).find(f=>f.id===version);
    if(!reel)throw new StudioError('Check the pinned ending again.',409);
    const {frames}=store.chapterFilms.origin(p,reel.board,1);
    original={board:reel.board,version,frames,format:reel.format,number:reel.number,
      path:'/studio/projects/'+p+'/content/storyboards/'+reel.board+'/1/reel?print='+version+'#film'};
  }
  const latest=store.missions.filmDiscussions(p,noteId,true).find(item=>item.replies?.length);
  const audition=cueTest(p,tools,{id,noteId,cut,side,original,latest});
  return {
    audition,
    path:'/studio/projects/'+p+'/revisions/'+revision+'/outcomes?note='+noteId,
    original,waited:reference.trigger==='wait',observation:filmObservation(note),
    team:latest?.replies?.length?{path:'/studio/projects/'+p+'/missions/'+latest.id,replies:latest.replies}:undefined
  };
}

// The review page and the final save use the same ordered pins. Reopening
// a saved cut must never silently pick a different movie or approval.
export async function serveCut(p,id,tools){
  const {store,request,response,query,formData,check,redirect,page,render,filmPrinter,libraryFiles,webBuilds}=tools;
  const {storyMovies:movies,storyLab:lab}=store;
  const root='/studio/projects/'+p;
  const get=request.method==='GET';
  if(!get&&request.method!=='POST')throw new StudioError('Method not allowed.',405);
  const listen=!get&&query.size===1&&query.get('sound')==='compare';
  const block=!get&&query.size===1&&['left','right'].includes(query.get('block'));
  const feedback=query.has('feedback');
  if(feedback&&!query.has('direct'))throw new StudioError('Choose the ending to direct.');
  const expected=names.length+Number(query.has('spots'))+Number(query.has('direct'))+Number(feedback)+Number(query.has('discussion'))+
    endingKeys.filter(key=>query.has(key)).length;
  if(get?query.size!==expected||!names.every(k=>query.has(k)):query.size&&!listen&&!block)
    throw new StudioError('Check the movie, game and final frame.');
  const fields=block?await formData(request,512,[...names,'request'],['carry']):listen?await formData(request,1024,[...names,...endingKeys,'direct','feedback','mission','cue'],['spots']):null;
  const cut=recipe(fields??(get?Object.fromEntries(query):await formData(request,512,names,[...endingKeys,'spots'])));
  const {review}=cut;
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The client disconnected. Open the cut again.',409);
    return lab.approved(p,id,review);
  }
  const take=current();
  const opening=movies.opening(p,id,review,cut);
  if(block){
    if(!opening.stage)throw new StudioError('Start from a staged opening.',409);
    if(fields.carry!==undefined&&fields.carry!=='yes')throw new StudioError('Choose whether to keep the opening setup.');
    if(fields.carry)store.filmStage.setupFor(p,opening.stage.take,opening.stage.id);
    const key=blockChoice(store,p,id,review,query.get('block'),opening.format,fields.request);
    const match=fields.carry?'&match='+opening.stage.take+'.'+opening.stage.id:'';
    return redirect(response,root+'/film-stage?board='+key+match);
  }
  if(listen||get&&query.has('direct')){
    const side=listen?fields.direct:query.get('direct');
    if(query.has('discussion')||!['A','B'].includes(side))
      throw new StudioError('Choose ending A or B from the cut.');
    if(take.passage!==null)throw new StudioError('Direct a separate ending from a standalone film.',409);
    const note=feedback||listen?await endingFeedback(p,tools,id,cut,side,fields?.feedback??query.get('feedback')):undefined;
    if(note){
      current();
      movies.opening(p,id,review,cut);
    }
    if(listen)return movieReply(tools,()=>compareCues(p,tools,fields,note.audition,current));
    return directEnding(p,tools,{take,cut,format:opening.format,side,note});
  }
  const saved=movies.find(p,id,review,cut);
  const available=!!(filmPrinter?.ready&&filmPrinter.opening&&webBuilds&&libraryFiles);
  const play=revision=>root+'/revisions/'+revision+'/play';
  if(get){
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; media-src 'self'; connect-src 'self'");
    const discussion=movies.discussion(p,take,cut,query.get('discussion'));
    const trial=movies.opening(p,id,review,{...cut,frame:comparisonFrame(cut.frame,opening.frames)});
    const staged=opening.stage?store.chapterReels.stageMenu(p,id,review):null;
    const films=take.passage===null?store.chapterReels.endingChoices(p,cut.version):null;
    return page(response,render({root,projectId:p,take,cut,opening,trial,films,staged,available,saved,discussion,history:movies.history(p,id,review,cut)}));
  }
  if(saved)return movieReply(tools,async()=>play(saved));
  if(!available)throw new StudioError('Enable local rendering and browser builds on this host.',409);
  return movieReply(tools,async()=>{
    for(const film of [opening,...(opening.endings??[])])await libraryFiles.verify(film.asset);
    const revision=await makeStoryMovie({take,filmPrinter,libraryFiles,webBuilds,opening,spots:cut.spots,check:current,
      save:build=>movies.save(p,id,review,build,cut)});
    current();
    return play(revision);
  });
}
