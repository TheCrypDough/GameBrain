import {Worker} from 'node:worker_threads';
import {arrayBuffer} from 'node:stream/consumers';
import {StudioError} from '../studio-fields.mjs';
import {streamLibraryZip} from '../library-zip.mjs';
import {packScene} from './inside-save.mjs';
import {revisionId} from './branch-rules.mjs';
import {godotFilm} from './film-godot.mjs';

export function convertFilm(page,branch,response){
  return convert({page,branch},[page],response);
}

export function convertPerformance(packet,response){
  return convert({packet},[],response);
}

function convert(workerData,transferList,response){
  return new Promise((resolve,reject)=>{
    const task=new Worker(new URL('./film-worker.mjs',import.meta.url),{
      workerData,transferList,execArgv:[]
    });
    const cancel=()=>void task.terminate();
    const timer=setTimeout(cancel,90000);
    response?.once('close',cancel);
    let output,failed=false;
    task.once('message',value=>{output=value;});
    task.once('error',()=>{failed=true;});
    task.once('exit',status=>{
      clearTimeout(timer);
      response?.off('close',cancel);
      if(status||failed||!output)reject(new StudioError(
        'Unable to prepare this film. Rebuild the saved copy or try fewer locations and smaller models.',409));
      else resolve(output);
    });
  });
}

// Read the exact, self-contained release. Never re-open source media,
// extract an uploaded web page, or turn a draft into a published build.
export async function downloadFilm(tools,p,resolve,branch){
  const {query,store,response,webBuilds}=tools;
  const id=query.get('godot');
  if(!revisionId(id))throw new StudioError('Choose a saved film revision.',404);
  if(!webBuilds)throw new StudioError('Enable browser builds on this Studio host.',409);
  const current=()=>{
    tools.check();
    if(response.destroyed)throw new StudioError('The download closed.',409);
    resolve(id);
    return store.revisionWebBuild(p,id).build;
  };
  return packScene(async()=>{
    const build=current(),asset=build.files[0];
    const kind=branch?'branching-film':'interactive-scene';
    if(build.provenance?.source!==kind||build.provenance?.version!==1||build.provenance?.offlineHtml!==true||
        build.files.length!==1||asset.path!=='index.html'||asset.bytes>80*1024*1024)
      throw new StudioError('Build a new playable copy before downloading an engine project.',409);
    const recheck=()=>{
      const now=current();
      if(now.id!==build.id||now.files[0]?.sha256!==asset.sha256)
        throw new StudioError('This saved build changed. Choose it again.',409);
    };
    const page=await arrayBuffer(webBuilds.archiveChunks(build,asset));
    recheck();
    const result=await convertFilm(page,branch,response);
    recheck();
    const documents=await godotFilm(result);
    response.setHeader('Cache-Control','private, no-store');
    return streamLibraryZip(response,null,{
      filename:'GameBrain-Godot-film.zip',documents,files:[],timestamp:Date.now(),recheck
    });
  });
}
