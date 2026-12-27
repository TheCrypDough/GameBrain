import {StudioError} from '../studio-fields.mjs';
import {moonBoard,moonChoices,moonSources} from './study.mjs';
import {harbor,lanternTake,lanternScene,endingChoices} from './lantern.mjs';
import {screenPath} from '../story-lab/endings.mjs';
import {printRehearsal} from '../manuscript/reel-job.mjs';

async function mixMoon({store,p,libraryFiles,filmPrinter,check}){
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
    if(full)return film.versionId;
    first=film.versionId;
  }
}

export async function openMoon(tools){
  const version=await mixMoon(tools);
  return '/studio/projects/'+tools.p+'/content/storyboards/'+moonBoard.id+'/1/reel?print='+version+'#film';
}

export async function openLight(tools){
  const {store,p,libraryFiles,filmPrinter,check}=tools;
  const version=await mixMoon(tools);
  const reels=store.chapterReels;
  const versions=[];
  for(const [i,{board}] of harbor.entries()){
    check();
    const id=store.chapterFilms.saveShort(p,board);
    const sources=await moonSources(store,p,libraryFiles,check,i);
    const current=()=>{
      check();
      const now=store.library.moon.branches[i].existing(p);
      if(!now?.length||now.some((pin,j)=>pin.versionId!==sources[j].versionId))
        throw new StudioError('Pin the original ending and its three sounds again.',409);
    };
    current();
    const job=reels.plan(p,id,endingChoices(sources),'1080p');
    const film=await printRehearsal({store,p,id,job,filmPrinter,libraryFiles,current});
    current();
    if(!film.pinned)throw new StudioError('Pin both original endings in the Library.',409);
    versions.push(film.versionId);
  }
  // Never attach to a replacement source or overwrite a later take.
  const cut={board:moonBoard.id,version,frame:164,endingA:versions[0],endingB:versions[1]};
  check();
  reels.opening(p,null,cut);
  const {latest}=store.storyLab.save(p,{id:lanternTake,scene:lanternScene,parent:null,fact:null});
  const take=store.storyLab.open(p,latest);
  if(take.status==='source-changed'||take.checks.blocks.length){
    return '/studio/projects/'+p+'/story-lab/'+latest+'?opening='+[moonBoard.id,version,164,...versions].join('.')+'#review';
  }
  return '/studio/projects/'+p+screenPath(latest,cut);
}
