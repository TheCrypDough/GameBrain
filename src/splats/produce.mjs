import { StudioError } from '../studio-fields.mjs';
import { picture,track } from './delivery.mjs';

const keys=['digest','review','room','feet','score'];
const again=()=>new StudioError('Reopen the saved pass and listen to the current mix before rendering.',409);
export async function produce({p,id,op,verified,base,json},tools){
  const {store,check,formData,request,response,filmPrinter,libraryFiles,redirect}=tools;
  const movies=store.splatFilms,key='splat-'+id;
  store.captures.open(p,id);
  if(op==='progress'&&request.method==='GET')return json(filmPrinter?.progress(key)??null);
  if(request.method!=='POST'||op==='progress')throw new StudioError('Choose a movie action.',405);
  const listen=op==='listen';
  const fields=await formData(request,1024,listen?keys:[...keys,'audio','confirm']);
  const {review,digest}=fields;
  function current(){
    check();
    if(response.destroyed)throw again();
    return movies.approved(p,id,review,digest);
  }
  const {take,pin}=current();
  if(pin&&!libraryFiles)throw new StudioError('Enable the private Library to reopen this capture.',409);
  if(listen){
    if(pin)await libraryFiles.verify(pin);
    const mix=track(take,fields);
    current();
    const bytes=mix.score.wave();
    response.writeHead(200,{'Content-Type':'audio/wav','Content-Length':bytes.length,
      'X-Audition':mix.digest,'X-Audible':mix.score.audible?'yes':'no','Cache-Control':'no-store'}).end(bytes);
    return;
  }
  if(!libraryFiles||fields.confirm!=='yes')throw again();
  const existing=movies.open(p,id);
  if(existing){
    if(existing.review!==review||existing.audio!==fields.audio||track(take,fields).digest!==existing.audio)throw again();
    if(pin)await libraryFiles.verify(pin);
    await libraryFiles.verify(existing);
  }else{
    if(!filmPrinter?.ready)throw new StudioError('Enable Chromium and FFmpeg on the Studio host.',409);
    const {data}=await verified(take);
    const plan=picture(take,data,fields);
    await filmPrinter.print({key,source:'splat',plan,check:current,save:async(file,report)=>{
      current();
      if(pin)await libraryFiles.verify(pin);
      return libraryFiles.retainGeneratedFiles([file],([snapshot])=>{
        current();
        return [movies.save(p,id,fields,plan,snapshot,report)];
      });
    }});
  }
  current();
  return redirect(response,base+'/'+id+'#film');
}
