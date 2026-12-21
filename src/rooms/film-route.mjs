import { StudioError } from '../studio-fields.mjs';
import { renderPlan,exposure,attest } from './film.mjs';

const job=id=>'location-film-'+id;

function summary({id,pin,style,layout,version,source,frames}){
  const {mode,sound}=style;
  return {id,layout,version,frames,source,mode,sound,terms:style.credit??'',
    ...(mode==='set'&&{quality:style.quality,time:style.time,coast:style.coast}),
    media:'/studio/library/assets/'+pin.asset_id+'/versions/'+pin.id};
}

export async function saveFilm({store,p,key,saved,settings,picture,filmPrinter,recheck}){
  const movies=store.roomMovies;
  const {libraryFiles,pins}=picture;
  const style=exposure(settings,picture,settings.sound,saved.plan);
  const take=movies.prepare(p,key,saved.id,style);
  const prior=movies.find(p,take);
  if(prior){
    try{await libraryFiles.verify(prior.pin);}
    catch{throw new StudioError('Restore the saved movie from a matching Studio backup.',409);}
    recheck();
    return summary(prior);
  }
  if(!filmPrinter?.ready)throw new StudioError('Enable local Chromium and FFmpeg on the Studio host.',409);
  const plan=await renderPlan(saved.plan,style,picture);
  const stamp=attest(plan);
  recheck();
  await filmPrinter.print({source:'walk',plan,key:job(saved.id),check:recheck,save:async(file,report)=>{
    for(const pin of pins)await libraryFiles.verify(pin);
    recheck();
    return libraryFiles.retainGeneratedFiles([file],([snapshot])=>{
      recheck();
      return [movies.keep(p,take,snapshot,report,stamp)];
    });
  }});
  recheck();
  return summary(movies.find(p,take));
}

export async function serveFilm({p,key,id,action,store,request,filmPrinter,data,formData,check}){
  if(!id)throw new StudioError('Choose a location film.',404);
  if(request.method==='GET'&&action==='progress'){
    store.library.places.rooms.latest(p,key,id);
    return data(filmPrinter?.progress(job(id))??null);
  }
  if(request.method==='GET'&&!action)return data(summary(store.roomMovies.open(p,id,key)));
  if(request.method==='POST'&&action==='ask'){
    const {at,focus}=await formData(request,512,['at','focus']);
    check();
    if(!/^(0|[1-9]\d{0,2})$/.test(at))throw new StudioError('Select one frame from the saved film.');
    return data({subject:'walk.'+store.roomMovies.mark(p,key,id,Number(at),focus)});
  }
  throw new StudioError('Open a saved movie or choose a review topic.',405);
}
