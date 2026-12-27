import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import {StudioError} from '../studio-fields.mjs';
import {verifiedFilm} from './film.mjs';
import {openingFilm} from './first-cut.mjs';

const validId=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u;
const keyFor=(p,id)=>'opening/'+p+'/'+id;

// No take, approval or Library record is made. The worker disposes of
// its scratch directory as soon as this response finishes or is aborted.
export async function serveOpeningFilm(p,tools){
  const {store,request,response,check,query,formData,filmPrinter}=tools;
  store.project(p);
  if(request.method==='GET'){
    const id=query.get('progress');
    if(query.size!==1||!validId.test(id))throw new StudioError('Choose one opening in progress.');
    check();
    const current=filmPrinter?.progress(keyFor(p,id));
    return response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
      .end(JSON.stringify(current??null));
  }
  if(request.method!=='POST'||query.size)throw new StudioError('Use the private opening preview.',405);
  const {id,opening,clue,frames,look}=await formData(request,4096,['id','opening','clue','frames','look']);
  if(!validId.test(id)||!/^[1-9]\d{1,2}$/u.test(frames))throw new StudioError('Choose the cut in your preview.');
  let plan;
  try{plan=openingFilm({opening,clue,frames:Number(frames),look})}
  catch{throw new StudioError('Check both lines, the cut and the backdrop.')}
  function active(){
    check();
    if(response.destroyed)throw new StudioError('The download closed. Your preview is unchanged.',409);
  }
  active();
  if(!filmPrinter?.ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
  return filmPrinter.print({key:keyFor(p,id),source:'opening',plan,check:active,async save({path},report){
    active();
    const file=await stat(path);
    if(!file.isFile()||file.size<1||file.size>64*1024*1024||!verifiedFilm(plan,file.size,report))
      throw new StudioError('The film check did not pass. Render your opening again.',409);
    active();
    response.writeHead(200,{
      'Content-Type':'video/mp4','Content-Disposition':'attachment; filename="gamebrain-opening.mp4"',
      'Content-Length':file.size,'Cache-Control':'no-store','X-GameBrain-Frames':String(plan.frames)
    });
    await pipeline(createReadStream(path),response);
  }});
}
