import {StudioError} from '../studio-fields.mjs';
import {releaseGame} from '../figure/game-release.mjs';
import {standalone} from '../figure/portable.mjs';
import {controls} from './play-page.mjs';

export function offlineRules({game}){
  return standalone('challenge',e=>controls(game,e));
}

export function serveChallenge(project,id,action,tools){
  const {store,formData,check,redirect,page,render,query,response,request,capabilities}=tools;
  const book=store.workflows.ruleGames,p=project.id;
  if(query.size||!/^[a-f0-9-]{36}$/u.test(id))throw new StudioError('Open a saved challenge.');
  check();
  response.setHeader('Cache-Control','private, no-store');
  if(action==='play-rules'){
    if(request.method!=='GET')throw new StudioError('Play the saved rules.',405);
    const challenge={...book.open(p,id),canBuild:project.media==='game'&&capabilities.web};
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'");
    return page(response,render({project,challenge}));
  }
  if(action==='rules-build'&&project.media!=='game')throw new StudioError('Build in a game project.',409);
  return releaseGame(p,id,action==='rules.html'?'play.html':'build',{...tools,
    async formData(req,size){return {data:JSON.stringify(await formData(req,size,['label']))};},
    reply:()=>redirect(response,'/studio/projects/'+p+'/workspace/'+id+'/play-rules')
  },{game:offlineRules,book,filename:'GameBrain-Challenge.html'});
}
