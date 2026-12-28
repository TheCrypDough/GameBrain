import {StudioError} from '../studio-fields.mjs';
import {finishMovie} from '../film-print/movie-route.mjs';

export function landscapeMovie(p,id,tools){
  const {store,request,response,filmPrinter}=tools;
  if(request.method!=='POST')throw new StudioError('Use movie controls on a saved landscape.',405);
  function current(){
    tools.check();
    if(response.destroyed)throw new StudioError('The landscape view disconnected.',409);
  }
  const movies=store.landscapeMovies;
  const record=movies.record(p,id);
  return finishMovie(tools,{p,key:'landscape-'+id,current,
    find:()=>movies.find(p,id),
    keep:(file,report)=>movies.keep(p,id,file,report),
    cut:()=>store.content.fromLandscape(p,id),
    render:filmPrinter?.landscape&&(job=>filmPrinter.landscape({...job,record}))});
}
