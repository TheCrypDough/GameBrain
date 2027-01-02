import {StudioError} from '../studio-fields.mjs';
import {releaseGame} from '../figure/game-release.mjs';
import {standalone} from '../figure/portable.mjs';
import {cinematicSource} from '../game-cinematics.mjs';
import {downloadRules} from './kit.mjs';
import {controls} from './play-page.mjs';

export function offlineRules({game}){
  return standalone('challenge',e=>controls(game,e),game.key);
}

export async function serveChallenge(project,id,action,tools){
  const {store,formData,check,redirect,page,render,query,response,request,capabilities}=tools;
  const book=store.workflows.ruleGames,p=project.id;
  if(query.size||!/^[a-f0-9-]{36}$/u.test(id))throw new StudioError('Open a saved challenge.');
  check();
  response.setHeader('Cache-Control','private, no-store');
  const reviews=store.workflows.playReviews;
  if(action==='play-review'){
    if(request.method!=='POST')throw new StudioError('Choose a move on the game page.',405);
    const {data}=await formData(request,14336,['data']);
    let body;
    try{body=JSON.parse(data);}catch{throw new StudioError('Review the moves and try again.');}
    check();
    return tools.reply(response,reviews.assign(p,id,body),201);
  }
  if(action==='play-replay'){
    if(request.method!=='GET')throw new StudioError('Open your playtest.',405);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'");
    return page(response,render({project,playReplay:reviews.inspect(p,id)}));
  }
  if(action==='play-rules'){
    if(request.method!=='GET')throw new StudioError('Play the saved rules.',405);
    const challenge={...reviews.offer(p,id),back:store.production.work.back(p,'rules',id),canBuild:project.media==='game'&&capabilities.web};
    if(challenge.revision&&challenge.canBuild&&capabilities.library){
      // A previous build is immutable. Never promise cues missing from it.
      try{
        const {build}=store.revisionWebBuild(p,challenge.revision);
        const {kind}=await cinematicSource(tools.webBuilds,build);
        challenge.film=kind==='level'?'ready':'earlier';
      }catch{challenge.film='unavailable';}
      check();
    }
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
    return page(response,render({project,challenge}));
  }
  if(action==='rules.zip'){
    if(request.method!=='GET')throw new StudioError('Download a saved game.',405);
    const saved=book.open(p,id);
    return downloadRules(response,saved.game,await offlineRules(saved),check);
  }
  if(action==='rules-build'&&project.media!=='game')throw new StudioError('Build in a game project.',409);
  return releaseGame(p,id,action==='rules.html'?'play.html':'build',{...tools,
    async formData(req,size){return {data:JSON.stringify(await formData(req,size,['label']))};},
    reply:()=>redirect(response,'/studio/projects/'+p+'/workspace/'+id+'/play-rules')
  },{game:offlineRules,book,filename:'GameBrain-Challenge.html'});
}
