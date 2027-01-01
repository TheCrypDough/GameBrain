import {StudioError} from '../studio-fields.mjs';
import {readArtwork} from '../motion/artwork.mjs';
import {finishMovie} from '../film-print/movie-route.mjs';
import {recipe} from './motion.mjs';

export async function titleMovie(p,id,move,seconds,tools,check){
  const {request,query,store,filmPrinter,libraryFiles}=tools;
  if(request.method!=='POST'||query.size)throw new StudioError('Use the motion controls on your saved title.',405);
  const plan=recipe(move,seconds);
  if(!plan)throw new StudioError('Choose a title motion and length.');
  const saved=store.titles.open(p,id);
  const movies=store.titleMovies;
  const find=()=>movies.find(p,id,move,seconds);
  const current=()=>{
    check();
    if(store.titles.open(p,id).proof!==saved.proof)throw new StudioError('Reopen this exact title first.',409);
  };
  async function join(){
    const report=await libraryFiles.checkFootage(saved.film,1,true);
    const video=report.streams.find(s=>s.type==='video');
    const end=Math.round((video.durationSeconds??report.durationSeconds)*1000);
    current();
    store.content.fromTitle(p,find().id,{id:saved.film.id,sha256:saved.film.sha256,end});
  }
  return finishMovie(tools,{p,key:'title-'+id+'-'+move+'-'+seconds,current,find,
    keep:(file,report)=>movies.keep(p,saved,move,seconds,file,report),
    cut:()=>store.content.fromTitle(p,find().id),join:saved.film?join:null,
    render:filmPrinter?.title&&(job=>filmPrinter.title({...job,record:{id,...plan},
      photo:()=>readArtwork(saved.picture,libraryFiles)}))});
}
