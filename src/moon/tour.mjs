import {StudioError} from '../studio-fields.mjs';
import {moonBoard,moonChoices,moonSources} from './study.mjs';
import {printRehearsal} from '../manuscript/reel-job.mjs';

export async function openMoon({store,p,libraryFiles,filmPrinter,check}){
  const id=store.chapterFilms.saveShort(p,moonBoard);
  const pins=await moonSources(store,p,libraryFiles,check);
  const reels=store.chapterReels;
  function confirm(){
    check();
    const current=store.library.moon.existing(p);
    if(!current?.length||current.some((row,i)=>row.versionId!==pins[i].versionId))
      throw new StudioError('Pin the original moon picture and sounds again.',409);
  }
  let first;
  for(const full of [false,true]){
    confirm();
    const job=reels.plan(p,id,moonChoices(pins,full),'1080p');
    const film=await printRehearsal({store,p,id,job,filmPrinter,libraryFiles,current:confirm});
    confirm();
    if(!film.pinned||first&&!reels.get(p,id,first)?.pinned)
      throw new StudioError('Pin both original Thread of Hope movies in the Library.',409);
    if(full)return '/studio/projects/'+p+'/content/storyboards/'+id+'/1/reel?print='+film.versionId+'#film';
    first=film.versionId;
  }
}
