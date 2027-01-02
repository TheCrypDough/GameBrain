import {attachScreening} from '../review-copy/pinned.mjs';
import {compareCut,otherCuts} from './cuts.mjs';
import {serveStill} from './stills.mjs';
import {StudioError} from '../studio-fields.mjs';

export async function serveFrameNotes([,p,movie,review],tools){
  const {store,libraryFiles,request,response,query,page,formData,check,render}=tools;
  const project=store.project(p),book=store.frameNotes;
  const cover=request.method==='GET'&&movie&&!review&&query.size===1&&query.get('cover');
  const compare=request.method==='GET'&&review&&review!=='still'&&query.size===2&&query.has('compare')&&query.has('at');
  if(query.size&&!cover&&!compare)throw new StudioError('Choose a project video or saved review.');
  if(review==='screen'){
    if(query.size)throw new StudioError('Choose a pinned movie to screen.');
    response.setHeader('Cache-Control','private, no-store');
    if(request.method==='POST'){
      const fields=await formData(request,10000,['confirm','digest','label','focus']);
      check();
      const id=await attachScreening(p,movie,fields,tools);
      return tools.redirect(response,'/studio/projects/'+p+'/canvas?revision='+id);
    }
    if(request.method!=='GET')throw new StudioError('Open the video to review it.',405);
    if(!libraryFiles||!tools.reviewMedia?.attachPin)throw new StudioError('Enable the Library and private reviews.',409);
    const pin=store.pinReviews.source(p,movie);
    await libraryFiles.verify(pin);
    check();
    const current=store.pinReviews.find(p,movie);
    if(current){await tools.reviewMedia.verify(current.media);check();}
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; media-src 'self'");
    return page(response,render({project,screen:{pin,current}}));
  }
  if(review==='still')return serveStill(p,movie,tools);
  if(request.method==='GET'){
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; media-src 'self'; connect-src 'self'; img-src 'self' blob:");
    if(!movie)return page(response,render({project,videos:book.list(p)}));
    if(!libraryFiles)throw new StudioError('Connect the project Library to watch this movie.',409);
    if(compare)return compareCut(p,movie,review,tools);
    const view=book.open(p,movie,review);
    if(cover){
      const source=book.chosenFrame(p,store.coverTrials.open(p,cover));
      if(!source||source.movie!==movie)throw new StudioError('Reopen the saved choice with its original video and clock.',409);
      await libraryFiles.verify(source.image);
      view.clock=source.clock;
      view.cover={trial:source.trial,frame:source.frame};
    }
    await libraryFiles.verify(view.file);
    check();
    if(tools.reviewMedia?.attachPin)view.screening=store.pinReviews.find(p,movie)??true;
    view.cuts=otherCuts(store.library.edits,p,view);
    return page(response,render({project,...view,canStill:!!(tools.sheetWorker?.canRender&&tools.sheetWorker.still)}));
  }
  if(request.method!=='POST'||!movie||review)throw new StudioError('Use the video to save another review.',405);
  if(!libraryFiles)throw new StudioError('Connect the project Library to save a review.',409);
  const {data}=await formData(request,2*1024*1024,['data']);
  let payload;
  try{payload=JSON.parse(data);}catch{throw new StudioError('Check your notes and try again.');}
  check();
  await libraryFiles.verify(book.file(p,movie));
  check();
  const {id}=book.save(p,movie,payload);
  return response.writeHead(201,{'Content-Type':'application/json'}).end(JSON.stringify({id}));
}
