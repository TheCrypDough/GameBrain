import {StudioError} from '../studio-fields.mjs';
import {releaseGame} from '../figure/game-release.mjs';
import {sceneGame} from './game-export.mjs';

export async function serveChoice([,p,source,action,before,id,release],tools){
  const {request,response,store,query,page,render,reply,formData,check}=tools;
  if(before&&action!=='play')throw new StudioError('Open scene history from a saved shot.',404);
  const project=store.project(p),desk=store.planes,book=desk.games;
  if(query.size&&(id||before||action!=='play'||query.size!==1||!query.has('frame')||request.method!=='GET'))
    throw new StudioError('Start with a saved shot from this project.');
  if(release)return releaseGame(p,id,release,tools,{game:row=>sceneGame(row,desk,p,tools),book,filename:'GameBrain-scene.html'});
  if(request.method==='GET'){
    if(action==='art'){
      const {drawings,shot}=desk.forPrint(p,source);
      return reply(response,{drawings,shot});
    }
    if(before){
      desk.open(p,source);
      return reply(response,book.history(p,source,Number(before)));
    }
    const view=book.view(p,source,id,query.get('frame'));
    view.canBuild=Boolean(tools.webBuilds);
    view.canPrint=Boolean(tools.filmPrinter?.ready);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; img-src 'self'");
    return page(response,render({project,view}));
  }
  if(action!=='play'||before||id||request.method!=='POST')throw new StudioError('Save from the scene editor.',405);
  const {data}=await formData(request,16384,['data']);
  let payload;
  try{payload=JSON.parse(data);}catch{throw new StudioError('Check your choice.');}
  check();
  return reply(response,book.save(p,source,payload));
}
