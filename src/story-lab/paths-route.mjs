import {StudioError} from '../studio-fields.mjs';
import {packPaths} from './portable.mjs';
import {filmOptions} from './route-film.mjs';
import {makePathMovie,movieSize} from './path-movie.mjs';
import {movieReply} from './movie.mjs';
import {hasSetGeometry} from './location.mjs';
import {parseTransition} from './transition.mjs';

export async function servePaths(p,id,tools,op){
  const {store,request,response,query,formData,check,redirect,page,render,webBuilds}=tools;
  const project=store.project(p),paths=store.storyPaths,root='/studio/projects/'+p;
  const base=root+'/story-lab';
  if(op==='transition'){
    function source(value){
      const link=parseTransition(value);
      if(link.take!==id)throw new StudioError('Open the transition from its first scene.',404);
      return link;
    }
    if(request.method==='GET'&&query.has('via')&&query.size===(query.has('discussion')?2:1)){
      const pair=paths.transition(p,source(query.get('via')),query.get('discussion'));
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
      return page(response,render({project,base,transition:pair}));
    }
    if(request.method!=='POST'||query.size)throw new StudioError('Open one transition before revising.');
    const {via,...fields}=await formData(request,2400,['via','id','opening']);
    check();
    const proposal=paths.tryOpening(p,source(via),fields);
    const location=base+'/'+proposal.id+'#review';
    if(request.headers.accept==='application/json')
      return response.writeHead(201,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({location}));
    return redirect(response,location);
  }
  if(request.method==='GET'&&query.size===1&&query.get('progress')==='1'){
    store.storyLab.open(p,id);
    const progress=tools.filmPrinter?.progress(id+'/linked-movie')??null;
    return response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(progress));
  }
  if(query.size)throw new StudioError('Choose the next scenes in the form.');
  const show=(draft,fields)=>{
    const {first,choices,builds,continuations}=paths.options(p,id);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
    const films=store.routeFilms.list(p,id);
    const built=scene=>!!scene.set&&hasSetGeometry({set:scene.set});
    const filmChoices=draft?filmOptions(draft.data,fields).map(option=>{
      const next=draft.data.next[option.route.split('-')[0]];
      return {...option,staged:built(draft.data.scenes[0])&&(next===null||built(draft.data.scenes[next]))};
    }):[];
    const canPrint=!!(tools.filmPrinter?.ready&&tools.libraryFiles);
    const movie=draft?.data.scenes.length>1?{...movieSize(draft.data),available:!!(webBuilds&&tools.filmPrinter?.ready)}:null;
    const staged=draft?.data.scenes.every(built);
    const canBlend=!!tools.cutExporter.canBlend&&filmChoices.some(option=>option.staged);
    return page(response,render({project,base,take:first,paths:{choices,builds,continuations,draft,fields,available:!!webBuilds,
      films,filmChoices,canPrint,movie,staged,canBlend}}));
  };
  if(request.method==='GET')return show();
  if(request.method!=='POST')throw new StudioError('Open the story before building.',405);
  const {intent,passage,...fields}=await formData(request,640,['intent','review','left','right'],['passage']);
  const reading=intent==='reading';
  if(reading?!passage:passage!==undefined)throw new StudioError('Choose whether to include the reviewed passage.');
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The client disconnected. Open the scene again.',409);
    return reading?paths.withPassage(p,id,fields,passage):paths.plan(p,id,fields);
  }
  const draft=current();
  if(intent==='rehearse')return show(draft,fields);
  if(['three','godot','unity','unreal'].includes(intent)){
    const linked=paths.linkedSources(p,id,fields);
    if(intent!=='three'&&linked.takes.some(t=>!hasSetGeometry(t.location)))
      throw new StudioError('Stage and approve each scene with a floor, wall or furnishing for this engine.',409);
    return tools.cutExporter.scene({response,saved:linked.takes[0],linked,recheck:current,engine:intent});
  }
  if(intent==='movie'){
    const {filmPrinter}=tools;
    if(!webBuilds)throw new StudioError('Enable local browser builds on the Studio host.',409);
    if(!draft.movie&&!filmPrinter?.ready)throw new StudioError('Enable local movie rendering on the Studio host.',409);
    const sources=paths.linkedSources(p,id,fields);
    return movieReply(tools,async()=>{
      if(draft.movie)await webBuilds.verify(store.revisionWebBuild(p,draft.movie).build);
      const revision=draft.movie||await makePathMovie({id,...sources,filmPrinter,webBuilds,
        check:current,save:build=>paths.saveMovie(p,id,fields,build)});
      current();
      return root+'/revisions/'+revision+'/play';
    });
  }
  if(intent!=='build'&&!reading)throw new StudioError('Choose a story action.');
  if(!webBuilds)throw new StudioError('Enable local browser builds on the Studio host.',409);
  if(draft.prior)await webBuilds.verify(store.revisionWebBuild(p,draft.prior).build);
  const revision=draft.prior||await packPaths(draft.data,webBuilds,async build=>{
    await webBuilds.verify(build);
    current();
    return paths.save(p,id,fields,build,passage);
  });
  current();
  return redirect(response,root+'/revisions/'+revision+'/play');
}
