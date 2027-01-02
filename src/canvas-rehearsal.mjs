import {gameSetup} from './option-setups.mjs';
import {workflows} from './workspace/workflows.mjs';
import {findSpecialist} from './specialist-roster.mjs';
import {canvasBrief,rehearsalSource} from './canvas-brief.mjs';
import {StudioError} from './studio-fields.mjs';
import {stageSetup} from './figure/pitch.mjs';
import {setRequest} from './figure/art-direction.mjs';
import {props,responses} from './figure/stage-dressing.mjs';
import {standalonePage} from './figure/portable.mjs';
import {preferredLevel} from './workspace/opening-crew.mjs';
import {levelContent} from './levels/page.mjs';
import {levelSetup} from './levels/pitch.mjs';
import {levelKind} from './levels/kinds.mjs';

const games={scroll:'Platformer',stealth:'Stealth',quest:'RPG quest',shooter:'First person',
  voxel:'Voxel island',life:'Household'};

// Reuse the production teams. A pitch describes the whole project. A
// rehearsal asks for one change the creator can judge on the current take.
function rehearsalCrews(genre,plan){
  const format=genre?games[genre]:'Camera';
  const rows=genre?[
    [genre,format,'Suggest one level setting to compare on the next attempt.'],
    ['input','Controls','Make the next input easier to read. Name a control I can adjust.'],
    ['debug','Debug','Ask for one missing observation and give me the shortest way to repeat a failure.']
  ]:[
    ['coverage','Camera','Choose one camera adjustment for this shot. Name the move, angle, lens or focus.'],
    ['staging','Look & light','Suggest one change to the look of the shot or the lighting of the whole scene.'],
    ['designsheet','Set design',setRequest(plan)],
    ['acting','Performance','Give the performer one playable gesture and name the frame to watch.']
  ];
  const details=[...new Set((plan?.dressing??[]).map(item=>item.kind).filter(kind=>Object.hasOwn(responses,kind)))].slice(0,3);
  let handoff='Tell me where control should change hands and which clue must survive Skip.';
  if(details.length){
    const options=details.map(kind=>props[kind]+' · '+responses[kind].label);
    handoff+=' If a moving clue helps, pick one of these. '+options.join(' ')+
      ' Name the object and the move together. Say when control begins, after the left or right choice, or on frame N.';
  }
  rows.push(['takeover','Film to play',handoff]);
  const teams=rows.map(([key,label,goal])=>{
    const {lead,title,jobs,test}=workflows.get(key);
    return {key,label,title,goal,check:test,leadId:lead,lead:findSpecialist(lead).name,
      members:jobs.map(([id,job])=>({id,job,name:findSpecialist(id).name}))};
  });
  const solo=genre?teams[0].members[0]:teams[0].members.find(row=>row.id==='cinematographer');
  teams.push({key:'solo',label:'One specialist',title:'Ask the '+solo.name,lead:solo.name,leadId:solo.id,members:[],
    goal:teams[0].goal,check:teams[0].check});
  return teams;
}

// No asset, project code or conversation is embedded. This surface accepts
// a fixed type of starter and builds the same controls the editor will open.
export async function canvasRehearsal({store,p,query,response,reply,check}){
  const id=query.get('brief'),type=query.get('type'),choice=query.get('genre');
  if(type==='player'&&query.has('lines')&&query.has('playTest')&&choice&&query.size===4){
    const keys=query.get('lines');
    const source=store.missions.canvasLines(p,keys);
    const {data}=gameSetup(source,choice,query.get('playTest'));
    return previewLevel(data,levelKind(choice),response,()=>{
      check();
      store.missions.canvasLines(p,keys);
    });
  }
  if(!id||!['game','player','film'].includes(type)||query.size!==2+Number(choice!==null)||
    (choice!==null&&(type==='film'||!Object.hasOwn(games,choice)))||type==='player'&&!choice)
    throw new StudioError('Choose a rehearsal from your brief.');
  const {text,range}=rehearsalSource(store,p,id,type==='player'?undefined:type);
  if(type==='film'){
    const {plan,a,b,labels}=stageSetup(text);
    const figures=[store.filmStage.standIn('a',a).data];
    if(b)figures.push(store.filmStage.standIn('b',b).data);
    return reply(response,{plan,figures,labels,range,teams:rehearsalCrews(null,plan)});
  }
  const suggested=preferredLevel(text);
  const genre=choice??(Object.hasOwn(games,suggested)?suggested:'scroll');
  const {data,labels}=levelSetup(genre,text),kind=levelKind(genre);
  if(type==='game')return reply(response,{genre,games,labels,range,teams:rehearsalCrews(genre),tryIt:kind.tryIt,matched:suggested===genre});
  return previewLevel(data,kind,response,()=>{
    check();
    if(canvasBrief(store,p,id)!==text)throw new StudioError('Reopen the current brief.',409);
  });
}

export function levelPlayer(data,kind){
  return standalonePage(kind.player,escape=>levelContent({view:{data,rehearsal:true},portable:true},escape));
}

export async function previewLevel(data,kind,response,verify){
  // Use the packaged player's exact script and style hashes. Only this
  // read-only starter may be framed here. No project media or network.
  const player=await levelPlayer(data,kind);
  return servePlayer(player,response,verify);
}

export function servePlayer({html,policy},response,verify){
  verify();
  response.setHeader('Cache-Control','private, no-store');
  response.setHeader('Content-Type','text/html; charset=utf-8');
  response.setHeader('Content-Security-Policy',policy+"; frame-ancestors 'self'; sandbox allow-scripts allow-pointer-lock");
  response.setHeader('Permissions-Policy','microphone=(), camera=(), display-capture=()');
  response.setHeader('Referrer-Policy','no-referrer');
  return response.end(html);
}
