import {StudioError} from '../studio-fields.mjs';
import {editionSubject} from './first-reader.mjs';
import {readingDesk} from './first-reader-page.mjs';

export async function serveReadingDesk(projectId,id,{store,session,firstPlays,webBuilds,request,response,query,check,formData,canvasReply,redirect,page}){
  if(!webBuilds)throw new StudioError('Enable local browser builds on the Studio host.',409);
  const subject=editionSubject(id);
  const path='/studio/projects/'+projectId+'/revisions/'+id+'/first-reader';
  if(request.method==='GET'&&query.size===1&&query.has('status')){
    const active=firstPlays.current(session,subject);
    if(active?.projectId!==projectId)return canvasReply(response,{waiting:false});
    return canvasReply(response,{id:active.id,waiting:Boolean(active.invite)});
  }
  const original=store.firstReaders.open(projectId,id);
  if(query.size&&(!query.has('response')||query.size!==(query.has('discussion')?2:1)))
    throw new StudioError('Choose one response.');
  const selected=query.has('response')&&store.firstReaders.read(projectId,id,query.get('response'));
  const review=selected&&store.firstReaders.discussion(projectId,original,selected,query.get('discussion'));
  if(request.method==='POST'){
    const fields=await formData(request,3600,[],['intent','close','id','field','line','post','role']);
    if(fields.intent==='proposal'){
      if(!selected||Object.keys(fields).length!==6||Object.hasOwn(fields,'close')||
        (fields.post&&query.has('discussion')&&fields.post!==query.get('discussion')))
        throw new StudioError('Use one line from the selected response.');
      check();
      await webBuilds.verify(original.build);
      check();
      const link={revision:id,response:selected.id};
      const saved=store.readingChanges.propose(projectId,original,link,fields);
      const location='/studio/projects/'+projectId+'/story-lab/'+saved.id+'#changes';
      if(request.headers.accept==='application/json')return canvasReply(response,{location});
      return redirect(response,location);
    }
    if(Object.keys(fields).length!==1)throw new StudioError('Use one invitation control.');
    check();
    if(fields.close){
      if(firstPlays.current(session,subject)?.projectId!==projectId)throw new StudioError('Reopen this reading.',409);
      firstPlays.cancel(session,subject,fields.close);
    }else if(fields.intent==='invite'){
      original.check();
      await webBuilds.verify(original.build);
      check();
      firstPlays.inviteEdition(session,projectId,id,original);
    }else throw new StudioError('Choose whether to invite one reader.');
    return redirect(response,selected?path+'?'+query:path);
  }
  if(request.method!=='GET')throw new StudioError('Open the reading or manage its link.',405);
  let ready=true;
  try{original.check()}catch(error){
    if(!(error instanceof StudioError))throw error;
    ready=false;
  }
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
  return page(response,readingDesk({project:store.project(projectId),id,original,ready,selected,review,
    proposal:selected&&store.readingChanges.result(projectId,{revision:id,response:selected.id}),
    active:firstPlays.current(session,subject),notes:store.firstReaders.list(projectId,id)}));
}
