import {samplerPage} from './sampler-page.mjs';
import {choicePreview} from './choice.mjs';
import {StudioError} from '../studio-fields.mjs';

const invalid=()=>new StudioError('Choose an offline story from the take log.');
function result(response,data){
  response.setHeader('Content-Type','application/json; charset=utf-8');
  return response.end(JSON.stringify(data));
}

// Authoring does not need a renderer. A previously saved version can still be
// read when the source is offline. Printing a visitor copy has its own checks.
export async function authorStory(p,id,tools){
  const {store,request,response,query,check,formData,page,trial}=tools;
  if(request.method==='POST'&&query.size===1&&query.get('screen')==='private'){
    if(request.headers['sec-fetch-dest']&&request.headers['sec-fetch-dest']!=='iframe')throw invalid();
    try{
      if(!trial)throw invalid();
      return await trial(p,id,tools,true);
    }catch(error){
      if(!(error instanceof StudioError)||response.headersSent)throw error;
      response.statusCode=error.status;
      response.setHeader('Content-Type','text/html; charset=utf-8');
      response.setHeader('Content-Security-Policy',"sandbox; default-src 'none'; frame-ancestors 'self'");
      return response.end('<!doctype html><html lang="en"><title>Check the scene</title>'+
        '<p>Return to the draft. Check your clip, approval and sign-in, then try again when the renderer is free.</p></html>');
    }
  }
  const take=store.takes.get(p,id);
  if(take.end_ms-take.start_ms>30000)throw invalid();
  if(request.method==='GET'){
    const choice=query.get('choice');
    if(query.size===1&&choice)return result(response,choicePreview(store.storyLab,p,choice));
    if(query.size===2&&choice&&query.has('passage')){
      const source=store.storyLab.approved(p,choice,query.get('passage'));
      if(!source.passage||source.passage.changed)throw new StudioError('This choice has no current chapter passage.',409);
      return result(response,{text:source.passage.text});
    }
    if(query.size&&!(query.size===1&&query.has('draft')))throw invalid();
    const view=store.storyPreviews.open(p,id,query.get('draft'));
    if(!take.pinned&&!view.saved)throw new StudioError('Pin the clip again before making a story.',409);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; media-src blob:; connect-src 'self'; frame-src 'self'");
    return page(response,samplerPage(p,take,store.storyLab.reviewedChoices(p),view,Boolean(take.pinned&&trial)));
  }
  if(request.method!=='POST'||query.size!==1||query.get('keep')!=='draft')throw invalid();
  const fields=await formData(request,65536,['latest','previous','title','credit','passage'],
    ['ending','choice','decision']);
  check();
  const saved=store.storyPreviews.keep(p,id,fields);
  return result(response,{id:saved});
}
