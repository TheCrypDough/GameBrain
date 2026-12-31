import {sendChoice} from './choice-export.mjs';
import {serveChoice} from './choice-route.mjs';
import {useInGame} from './game.mjs';
import {StudioError} from '../studio-fields.mjs';
import {storyWave} from '../story-wave.mjs';
import {returnSounds} from '../transition-cues.mjs';
import {checkSources,selectedFilms} from './selection.mjs';
import {sendFilmPack} from './export.mjs';
import {sceneSetPage} from './page.mjs';
import {planMoment,proposedMoment} from './crew.mjs';

const id='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
export const sceneSetRoute=new RegExp(`^/studio/projects/(${id})/content/scenes(?:/(${id})(?:/(edit|download|crew|game))?|/sound/([A-Za-z0-9_-]+))?$`);

export async function serveSceneSets(match,host){
  const [,p,key,action,sound]=match;
  const {store,request,response,query,formData,nativeFilmExport,page,check,json,redirect,guideHash,editorHash}=host;
  const desk=store.sceneSets;
  const project=store.project(p);
  const base='/studio/projects/'+p+'/content/scenes';
  if(sound){
    if(request.method!=='GET'||!Object.hasOwn(returnSounds,sound))throw new StudioError('Choose a return sound.',404);
    const wav=storyWave(sound);
    response.writeHead(200,{'Content-Type':'audio/wav','Content-Length':wav.length,'Cross-Origin-Resource-Policy':'same-origin'});
    return response.end(wav);
  }
  const current=key?desk.get(p,key):null;
  const detail=current?.entries[0].detail;
  if(!action||action==='edit'){
    if(detail||!current&&query.has('detail'))return serveChoice({project,base,current,detail,edit:!current||action==='edit'},host);
  }
  if(detail&&action!=='download')throw new StudioError('Open the playable cut for this action.',409);
  if(action==='game')return useInGame(current,base,host);
  if(action==='crew'){
    if(request.method!=='POST')throw new StudioError('Start the discussion from a saved scene.',405);
    const fields=await formData(request,8192,['request','slot','original','alternate','a','b','scene','fact']);
    check();
    const workflow=planMoment(store,p,current,fields);
    return redirect(response,'/studio/projects/'+p+'/workspace/'+workflow.id);
  }
  if(action==='download'){
    if(request.method!=='POST')throw new StudioError('Use the download button on the saved scene set.',405);
    const {format}=await formData(request,128,['format']);
    if(!(detail&&format==='choice-html')&&!['film-pack','godot-scenes','unity-scenes','unreal-scenes'].includes(format))throw new StudioError('Choose a scene player.');
    const selection=async recheck=>{
      const selected=await selectedFilms(desk.plan(p,null,current),current.created,host,recheck);
      if(detail)selected.decision=desk.decision(p,detail,current.entries);
      return selected;
    };
    if(format==='choice-html')return sendChoice(response,await selection(check),check);
    if(format==='film-pack')return sendFilmPack(response,await selection(check),check);
    if(!nativeFilmExport)throw new StudioError('Configure a local conversion folder for the desktop players.',409);
    return nativeFilmExport(response,p,null,format,check,selection);
  }
  const edit=!current||action==='edit';
  const trial=action==='edit'?proposedMoment(store,p,current,query):null;
  if(request.method==='POST'&&edit){
    const {data}=await formData(request,48*1024,['data']);
    let draft;
    try{draft=JSON.parse(data);}catch{throw new StudioError('Review the scenes before saving.');}
    const plan=desk.plan(p,key??null,draft);
    await checkSources(plan,host,check);
    // Resolve the original selections again in the write transaction.
    const saved=desk.save(p,key??null,draft,trial);
    return json(response,{location:base+'/'+saved},201);
  }
  if(request.method!=='GET')throw new StudioError('Open your scene set.',405);
  const options=desk.options(p).filter(item=>item.kind==='render'?host.reviewMedia:host.libraryFiles);
  let chosen;
  if(!current&&(query.has('render')||query.has('pin'))){
    const kind=query.has('render')?'render':'pin';
    chosen=options.find(item=>item.kind===kind&&item.id===query.get(kind));
    if(!chosen)throw new StudioError('Open a finished film or a pinned video in this project.',404);
  }
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    `; script-src '${guideHash}' '${editorHash}'; media-src 'self'; connect-src 'self'`);
  return page(response,sceneSetPage({base,project,current,chosen,edit,options,editorHash,native:!!nativeFilmExport,
    games:!edit&&host.webBuilds&&host.libraryFiles?store.cinematicGames(p):null,
    copies:!edit?desk.copies(p,key):[],trial,discussions:!edit?desk.discussions(p,key):[],history:desk.history(p,current?.series),others:current?desk.history(p):[]}));
}
