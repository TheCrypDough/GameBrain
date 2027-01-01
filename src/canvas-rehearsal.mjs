import {canvasBrief,rehearsalSource} from './canvas-brief.mjs';
import {StudioError} from './studio-fields.mjs';
import {stageSetup} from './figure/pitch.mjs';
import {standalonePage} from './figure/portable.mjs';
import {preferredLevel} from './workspace/opening-crew.mjs';
import {levelContent} from './levels/page.mjs';
import {levelSetup} from './levels/pitch.mjs';
import {levelKind} from './levels/kinds.mjs';

const games={scroll:'Platformer',stealth:'Stealth',quest:'RPG quest',shooter:'First person',
  voxel:'Voxel island',life:'Household'};

// No asset, project code or conversation is embedded. This surface accepts
// a fixed type of starter and builds the same controls the editor will open.
export async function canvasRehearsal({store,p,query,response,reply,check}){
  const id=query.get('brief'),type=query.get('type'),choice=query.get('genre');
  if(!id||!['game','player','film'].includes(type)||query.size!==2+Number(choice!==null)||
    (choice!==null&&(type==='film'||!Object.hasOwn(games,choice)))||type==='player'&&!choice)
    throw new StudioError('Choose a rehearsal from your brief.');
  const {text,range}=rehearsalSource(store,p,id,type==='player'?undefined:type);
  if(type==='film'){
    const {plan,a,b,labels}=stageSetup(text);
    const figures=[store.filmStage.standIn('a',a).data];
    if(b)figures.push(store.filmStage.standIn('b',b).data);
    return reply(response,{plan,figures,labels,range});
  }
  const suggested=preferredLevel(text);
  const genre=choice??(Object.hasOwn(games,suggested)?suggested:'scroll');
  const {data,labels}=levelSetup(genre,text),kind=levelKind(genre);
  if(type==='game')return reply(response,{genre,games,labels,range,tryIt:kind.tryIt,matched:suggested===genre});
  // Use the packaged player's exact script and style hashes. Only this
  // read-only starter may be framed here. No project media or network.
  const {html,policy}=await standalonePage(kind.player,escape=>
    levelContent({view:{data,rehearsal:true},portable:true},escape));
  check();
  if(canvasBrief(store,p,id)!==text)throw new StudioError('Reopen the current brief.',409);
  response.setHeader('Content-Type','text/html; charset=utf-8');
  response.setHeader('Content-Security-Policy',policy+"; frame-ancestors 'self'; sandbox allow-scripts allow-pointer-lock");
  response.setHeader('Permissions-Policy','microphone=(), camera=(), display-capture=()');
  response.setHeader('Referrer-Policy','no-referrer');
  return response.end(html);
}
