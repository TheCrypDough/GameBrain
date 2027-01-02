import {canCarryMovie,portableFilm} from '../portable-film.mjs';
import {canCarryLevel,verifiedLevelMovie} from '../levels/movie.mjs';
import {portableWorld,webBuildFingerprint} from '../web-build.mjs';
import {StudioError} from '../studio-fields.mjs';
import {streamLibraryZip} from '../library-zip.mjs';
import {gameSource} from './reply.mjs';
import {playPage} from './export.mjs';

export function reviewKind(store,p,id,build){
  if(build.playableFilm)return canCarryMovie(build)?'movie':null;
  if(build.cinematic?.kind==='level')return canCarryLevel(store,p,build)?'level':null;
  if(build.cinematic)return null;
  if(portableWorld(build)){
    return ['interactive-scene','branching-film','radio-film'].includes(build.provenance.source)?'story':'game';
  }
  // The older Studio editors register the original through a project
  // relation. An uploaded index.html alone is never enough.
  if(build.files.length!==1||build.files[0].path!=='index.html')return null;
  if(store.planes.games.original(p,id))return 'story';
  return store.levels.original(p,id)||store.visits.original(p,id)||store.encounters.original(p,id)||
    store.landscapes.original(p,id)||store.workflows.ruleGames.original(p,id)?'game':null;
}

export function reviewBuild(store,p,id){
  const {label,build}=store.revisionWebBuild(p,id);
  const kind=reviewKind(store,p,id,build);
  if(!kind)throw new StudioError('Choose a revision that supports a standalone HTML download.',409);
  const source=gameSource(id,build.id,webBuildFingerprint(build));
  return {label,build,source,kind};
}

// Use exactly the offline player and movie bytes this Studio already
// exports. Keep the feedback page separate, offline and without a frame.
export async function downloadTest(response,store,p,webBuilds,game,recheck){
  const {kind,source,build}=game;
  let chunks,size;
  if(kind==='movie')chunks=await portableFilm(build,webBuilds);
  else if(kind==='level')chunks=(await verifiedLevelMovie(store,p,build,webBuilds)).page;
  else{
    await webBuilds.verify(build);
    size=build.files[0].bytes;
    chunks=()=>webBuilds.archiveChunks(build,build.files[0]);
  }
  const edition=source.slice(0,12),name='Play-'+edition+'.html';
  const page=playPage({edition,source,name,kind});
  return streamLibraryZip(response,{archiveChunks:chunks},{filename:'playtest-'+edition+'.zip',
    documents:{'Feedback.html':page},files:[{path:name,version:{size}}],timestamp:new Date(),recheck});
}
