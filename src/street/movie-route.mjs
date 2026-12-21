import { StudioError } from '../studio-fields.mjs';

const key=id=>'street-'+id;
export async function streetMovieRoute(p,id,op,{store,filmPrinter,libraryFiles,request,response,formData,check,redirect}) {
  const movies=store.streetMovies;
  const root='/studio/projects/'+p,base=root+'/street/'+id;
  if(request.method==='GET'&&op==='progress'){
    store.streets.open(p,id);
    const progress=filmPrinter?.progress(key(id))??null;
    return response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(progress));
  }
  if(request.method!=='POST'||op==='progress')throw new StudioError('Choose a movie action.',405);
  if(!libraryFiles)throw new StudioError('Enable the private Library to save a film.',409);
  const current=()=>{
    check();
    if(response.destroyed)throw new StudioError('The device disconnected. Reopen the saved street.',409);
  };
  const place=op==='place';
  const fields=await formData(request,160,place?['digest','source']:['digest','confirm']);
  const {digest,source}=fields;
  current();
  const {plan,movie}=movies.open(p,id,digest);
  if(movie) {
    try{await libraryFiles.verify(movie)}
    catch{throw new StudioError('Restore the saved movie from a matching Studio backup.',409)}
    current();
  }
  if(place){
    const board=movies.place(p,id,digest,source);
    return redirect(response,root+'/content/storyboards/'+board.id+'/'+board.version);
  }
  if(fields.confirm!=='yes')throw new StudioError('Confirm the private film render before starting.');
  if(!movie) {
    if(!filmPrinter?.ready)throw new StudioError('Enable Chromium and FFmpeg on the Studio host.',409);
    await filmPrinter.print({key:key(id),source:'street',plan,check:current,save:(file,report)=>{
      current();
      return libraryFiles.retainGeneratedFiles([file],([snapshot])=>{
        current();
        return [movies.save(p,id,digest,snapshot,report)];
      });
    }});
  }
  return redirect(response,base+'#film');
}
