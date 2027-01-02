import {StudioError} from '../studio-fields.mjs';
import {ruleKit} from '../rule-lab/kit.mjs';
import {courseKit} from './kit.mjs';
import {readyCourse} from './route.mjs';
import {canCarryLevel} from './movie.mjs';
import {stageGameFilms} from './screening-kit.mjs';

// A web archive can contain arbitrary code. Offer native builds only for
// original saves linked to this project and revision in Studio's database.
export function savedGameSource(store,p,revision,build){
  const film=Boolean(build?.cinematic);
  if(film&&!canCarryLevel(store,p,build))return null;
  const original=film?build.cinematic.revisionId:revision;
  const level=store.levels?.sourceTake(p,original);
  if(level)return {level,film};
  const rule=store.workflows?.ruleGames?.source(p,original);
  return rule?{rule,film}:null;
}

async function playOnly({store,webBuilds,libraryFiles},p,build,source){
  const bad=()=>new StudioError('Reopen the saved game and check the browser revision before building.',409);
  if(build.files.length!==1||build.files[0].path!=='index.html'||build.cinematic)throw bad();
  await webBuilds.verify(build);
  return source.rule
    ?await ruleKit(store.workflows.ruleGames.open(p,source.rule).game)
    :await courseKit(await readyCourse(store,p,source.level,libraryFiles,()=>{}));
}

export async function savedGameFiles(tools,p,build,source,directory,signal){
  const documents=source.film?await stageGameFilms(tools,p,build,source,directory,signal):await playOnly(tools,p,build,source);
  // Only engine files made by our two kit generators enter the worker.
  // Never stage HTML, the workspace, or anything from an uploaded folder.
  const files={};
  for(const [key,value] of Object.entries(documents)){
    if(key.startsWith('godot/'))files[key.slice(6)]=value;
  }
  return files;
}
