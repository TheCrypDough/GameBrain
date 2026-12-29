import {StudioError} from '../studio-fields.mjs';
import {drawPlayerActions} from './player-actions.mjs';
import {previewArt} from './actor.mjs';

export async function serveRun(p,project,tools){
  const {request,response,store,query,page,render,reply,formData,check}=tools;
  const source=query.get('tryTeams');
  if(request.method==='GET'){
    const trial=store.runRehearsals.prepare(p,source);
    const art=await previewArt(drawPlayerActions(trial.player.data,trial.player.name));
    check();
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'");
    return page(response,render({project,view:{trial,data:trial.level.data,art}}));
  }
  if(request.method!=='POST')throw new StudioError('Play the draft from Producer room first.',405);
  const {stamp}=await formData(request,512,['stamp']);
  check();
  return reply(response,store.runRehearsals.save(p,{source,stamp}),201);
}
