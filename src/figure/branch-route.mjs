import {downloadFilm} from './film-download.mjs';
import {verifyLines} from './inside-line-audio.mjs';
import {required,StudioError} from '../studio-fields.mjs';
import {playRecord,sceneMaterials,branchMovie,scenePins,packScene} from './inside-save.mjs';
import {preparePayoff,payoffTeam,payoffCredits,directionNotes} from './payoff-crew.mjs';
import {connectScenes,revisionId,sceneMemory} from './branch-rules.mjs';

function check(ok,message='Open a saved branching film or a playable scene from this project.',status=404){
  if(!ok)throw new StudioError(message,status);
}
function inspect(store,p,id){
  check(revisionId(id));
  const {build,label}=store.revisionWebBuild(p,id);
  if(!build.branchFilm||build.provenance?.source!=='branching-film')throw new StudioError('Choose a branching film.',404);
  const {rows,title,memories=[],credits=[],directions=[]}=build.branchFilm;
  return {id,rows,title,label,memories,credits,directions};
}

function playable(store,p,id){
  check(revisionId(id));
  const {build}=store.revisionWebBuild(p,id);
  check(build.inside&&build.provenance?.source==='interactive-scene');
  const record=store.filmStage.open(p,build.inside.take,build.inside.scene);
  const {settings,lines}=playRecord(store,p,record,id);
  return {record,settings,lines};
}

function view(store,p,query){
  check(query.size===0||query.size===1&&(query.has('source')||query.has('revision')||query.has('crew')));
  const previous=query.has('revision')?inspect(store,p,query.get('revision')):null;
  const team=query.has('crew')?payoffTeam(store,p,query.get('crew')):null;
  const ids=(team?.draft??previous)?.rows.map(row=>row.id)??[];
  if(query.has('source')){
    const id=query.get('source');
    playable(store,p,id);
    ids.push(id);
  }
  const data=store.filmStage.films(p,ids);
  const {history}=data;
  const sources=data.sources.map(({plan,settings,hasLines,...row})=>({
    ...row,settings:JSON.parse(settings),media:sceneMaterials({plan:JSON.parse(plan)},hasLines)
  }));
  for(const id of ids)check(sources.some(row=>row.id===id));
  return {base:'/studio/projects/'+p,previous,sources,history,team,first:ids[0]};
}

export async function serveBranchFilm(p,tools){
  const {request,query,response,store,formData,webBuilds,libraryFiles,reply}=tools;
  store.project(p);
  if(request.method==='GET'){
    if(query.size===1&&query.has('godot'))return downloadFilm(tools,p,key=>inspect(store,p,key),true);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'");
    return tools.page(response,tools.render(view(store,p,query)));
  }
  if(request.method==='POST'&&query.size===1&&query.get('crew')==='prepare')return preparePayoff(tools,p,playable);
  check(request.method==='POST'&&!query.size);
  check(webBuilds,'Enable browser builds on this Studio host.',409);
  const {data}=await formData(request,98304,['data']);
  let body,graph,memory;
  const cast=new Map();
  const resolve=id=>{if(!cast.has(id))cast.set(id,playable(store,p,id));return cast.get(id);};
  try{
    body=JSON.parse(data);
    graph=connectScenes(body?.rows);
    memory=sceneMemory(graph,body.memories===undefined?[]:body.memories,false,i=>resolve(graph.rows[i].id).settings);
  }catch(error){
    if(error instanceof StudioError)throw error;
    throw new StudioError(error instanceof SyntaxError?'Choose saved scenes for this film.':error.message);
  }
  const {rows,targets,count}=graph;
  const {memories,compiled}=memory;
  const credits=payoffCredits(store,p,memories,body.credits);
  const directions=directionNotes(memories,body.directions);
  check(revisionId(body.request)&&[body.title,body.label].every(v=>typeof v==='string'&&v.isWellFormed()&&!/\p{Cc}/u.test(v)),
    'Name this film and its private revision.',400);
  const title=required(body.title,'Film title',80),label=required(body.label,'Revision label',80);
  function active(){
    tools.check();
    if(response.destroyed)throw new StudioError('The film editor disconnected.',409);
  }
  active();
  const prior=store.filmStage.filmRequest(p,body.request);
  if(prior){
    const saved=inspect(store,p,prior);
    check(saved.title===title&&saved.label===label&&JSON.stringify(saved.rows)===JSON.stringify(rows)&&
      JSON.stringify(saved.memories)===JSON.stringify(memories)&&
      JSON.stringify(saved.credits)===JSON.stringify(credits)&&
      JSON.stringify(saved.directions)===JSON.stringify(directions),
      'That request already saved a different film.',409);
    await webBuilds.verify(store.revisionWebBuild(p,prior).build);
    active();return reply(response,{id:prior});
  }
  return packScene(async()=>{
    const scenes=rows.map(({id})=>resolve(id));
    check(body.include===true||!scenes.some(({record,lines})=>sceneMaterials(record,lines).length),
      'Review every scene and confirm the media to include.',400);
    const content=await branchMovie(store,p,scenes,title,targets,libraryFiles,active,compiled);
    active();
    const id=await webBuilds.assemble([{path:'index.html',content}],build=>{
      active();
      for(const {record,settings,lines} of scenes){
        scenePins(store,p,record);
        verifyLines(store,p,settings,lines);
      }
      return store.addRevision(p,{label,destination:'browser',
        notes:`Branching film with ${rows.length} scenes and ${count} possible routes. Check both watch and skip at each decision.`},
        null,null,{...build,branchFilm:{request:body.request,title,rows,memories,credits,directions},
          provenance:{source:'branching-film',engine:'three',version:1,offlineHtml:true}});
    });
    return reply(response,{id},201);
  });
}
