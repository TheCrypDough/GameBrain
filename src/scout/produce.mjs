import { StudioError } from '../studio-fields.mjs';
import { packScout } from './pack.mjs';
import { workprint } from './delivery.mjs';

export async function produce({p,id,op,withScene,json,base},tools) {
  const {store,check,formData,request,response,redirect,filmPrinter,libraryFiles}=tools;
  const key='scout-'+id;
  const take=store.scouts.open(p,id);
  if(op==='progress'&&request.method==='GET')return json(filmPrinter?.progress(key)??null);
  if(request.method!=='POST'||op==='progress')throw new StudioError('Choose a location export.',405);
  const {confirm,digest}=await formData(request,180,['confirm','digest']);
  if(confirm!=='yes'||digest!==take.digest||take.report.blocked)
    throw new StudioError('Review a clear route and confirm private rights for the selected export.',409);
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The device disconnected. Reopen this location.',409);
  }
  function pins(){
    current();
    store.scouts.input(p,take.key,take.stamp);
  }
  pins();
  if(op==='inside.html'){
    const bytes=await withScene(take.key,take.stamp,(_,verified)=>packScout(take,verified));
    pins();
    response.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes.length,
      'Content-Disposition':'attachment; filename="walkable-shot-v'+take.version+'.html"','Cache-Control':'no-store'});
    return response.end(bytes);
  }
  if(!libraryFiles)throw new StudioError('Enable the private Library to save a film.',409);
  const movie=store.scoutFilms.open(p,id,digest);
  if(movie) {
    try{await libraryFiles.verify(movie);}
    catch{throw new StudioError('Restore the saved recording from a matching Studio backup.',409);}
  } else {
    if(!filmPrinter?.ready)throw new StudioError('Enable Chromium and FFmpeg on the Studio host.',409);
    const {plan,credits}=await withScene(take.key,take.stamp,(_,verified)=>
      ({plan:workprint(take,verified),credits:verified.scene.credits}));
    await filmPrinter.print({key,source:'scout',plan,check:current,save:(file,report)=>{
      pins();
      return libraryFiles.retainGeneratedFiles([file],([snapshot])=>{
        pins();
        return [store.scoutFilms.save(p,id,digest,plan,credits,snapshot,report)];
      });
    }});
  }
  current();
  return redirect(response,base+'/'+id+'#film');
}
