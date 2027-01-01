import {createHash,randomUUID} from 'node:crypto';
import {NewerReview} from './feedback-store.mjs';
import {StudioError} from '../studio-fields.mjs';

export async function serveCoverTrials([,p,id,feedback,review],tools){
  const {store,libraryFiles,request,response,query,formData,check,page,render}=tools;
  const project=store.project(p),book=store.coverTrials;
  if(query.size)throw new StudioError('Open a cover comparison inside this project.');
  if(!libraryFiles)throw new StudioError('Connect this Studio Library first.',409);
  async function verify(cards){
    const seen=new Map(),images=book.files(p,cards);
    for(const [i,image] of images.entries()){
      if(seen.has(image.id))continue;
      try{
        const bytes=await libraryFiles.readImage(image);
        // Vibe Package hashes the base64 text. Never substitute a filename or
        // confuse this with the hash of the original bytes used by the Library.
        seen.set(image.id,feedback?createHash('sha256').update(bytes.toString('base64'),'ascii').digest('hex'):null);
      }catch(e){
        if(e instanceof StudioError)throw new StudioError('Check the original Library file for option '+String.fromCharCode(65+i)+'.',409);
        throw e;
      }
    }
    check();
    return images.map(i=>seen.get(i.id));
  }
  if(request.method==='GET'){
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; img-src 'self'");
    if(id){
      const missing=book.restore(p,id);
      if(missing.length)return page(response,render({missing,project,work:'comparison',
        back:'/studio/projects/'+p,retry:'/studio/projects/'+p+'/content/covers/'+id+
          (feedback?'/feedback'+(review?'/'+review:''):'')}),409);
    }
    const digests=id&&await verify(book.open(p,id).cards);
    const trial=id?book.open(p,id):null;
    if(feedback){
      const saved=review&&book.feedback.open(p,review,digests);
      if(saved&&saved.trial!==trial.id)throw new StudioError('Open this review from its original comparison.',404);
      return page(response,tools.renderFeedback({project,trial,digests,images:book.files(p,trial.cards),
        history:book.feedback.list(p,id),saved}));
    }
    const from=trial&&store.frameNotes.chosenFrame(p,trial);
    return page(response,render({project,trial,from,images:book.options(p),
      history:book.list(p),next:randomUUID()}));
  }
  if(request.method!=='POST'||id&&!feedback||review)throw new StudioError('Save your work as a new version.',405);
  const {data}=await formData(request,feedback?4*1024*1024:32768,['data']);
  let value;
  try{value=JSON.parse(data);}catch{throw new StudioError('Check your comparison.');}
  check();
  let saved;
  if(feedback){
    const digests=await verify(book.open(p,id).cards);
    try{saved=book.feedback.save(p,id,digests,value);}
    catch(e){
      if(!(e instanceof NewerReview)||value.mode!=='write'||!e.latest)throw e;
      return response.writeHead(409,{'Content-Type':'application/json'}).end(JSON.stringify({latest:e.latest}));
    }
  }else{
    await verify(value?.cards);
    saved=book.save(p,value);
  }
  return response.writeHead(201,{'Content-Type':'application/json'}).end(JSON.stringify({id:saved.id}));
}
