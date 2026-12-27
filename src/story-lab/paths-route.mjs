import {StudioError} from '../studio-fields.mjs';
import {packPaths} from './portable.mjs';

export async function servePaths(p,id,tools){
  const {store,request,response,query,formData,check,redirect,page,render,webBuilds}=tools;
  if(query.size)throw new StudioError('Choose the next scenes in the form.');
  const project=store.project(p),paths=store.storyPaths,root='/studio/projects/'+p;
  const base=root+'/story-lab';
  const show=(draft,fields)=>{
    const {first,choices,builds}=paths.options(p,id);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
    return page(response,render({project,base,take:first,paths:{choices,builds,draft,fields,available:!!webBuilds}}));
  };
  if(request.method==='GET')return show();
  if(request.method!=='POST')throw new StudioError('Open the story before building.',405);
  const {intent,...fields}=await formData(request,640,['intent','review','left','right']);
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The client disconnected. Open the scene again.',409);
    return paths.plan(p,id,fields);
  }
  const draft=current();
  if(intent==='rehearse')return show(draft,fields);
  if(intent!=='build')throw new StudioError('Choose a story action.');
  if(!webBuilds)throw new StudioError('Enable local browser builds on the Studio host.',409);
  if(draft.prior)await webBuilds.verify(store.revisionWebBuild(p,draft.prior).build);
  const revision=draft.prior||await packPaths(draft.data,webBuilds,async build=>{
    await webBuilds.verify(build);
    current();
    return paths.save(p,id,fields,build);
  });
  current();
  return redirect(response,root+'/revisions/'+revision+'/play');
}
