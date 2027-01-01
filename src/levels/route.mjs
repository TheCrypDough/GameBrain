import {levelColor} from './color.mjs';
import {projectVoice} from '../quest/project-voice.mjs';
import {serveEnsemble} from '../quest/ensemble-route.mjs';
import {roles as questRoles} from '../quest/costume.mjs';
import {questPlayers,travelerArt} from '../quest/cast.mjs';
import {levelBrief,planTeam} from './direction.mjs';
import {gameSounds,cueChoices} from './sound-cues.mjs';
import {servePlayer} from './player-route.mjs';
import {StudioError} from '../studio-fields.mjs';
import {serveRun} from './team-play-route.mjs';
import {castingOptions,gameArt,readActor} from './actor.mjs';
import {takePart,takeKey} from './action-id.mjs';
import {releaseGame} from '../figure/game-release.mjs';
import {standalone} from '../figure/portable.mjs';
import {fromPiece} from '../production/starters.mjs';
import {canvasBrief} from '../canvas-brief.mjs';
import {levelSetup,levelStart} from './pitch.mjs';
import {playSuggestions} from './canvas-settings.mjs';
import {downloadCourse} from './kit.mjs';
import {levelModel} from './scenery-route.mjs';
import {levelContent} from './page.mjs';
import {levelKind,genreOf} from './kinds.mjs';

export async function platformHTML(settings,art=null,sounds=null,playHints=[],playerColor=null,opening=null){
  const {readLevel,problem,layout,player}=levelKind(genreOf(settings));
  const data=readLevel(settings);
  const issue=problem(layout(data));
  if(issue)throw new StudioError(issue,409);
  return standalone(player,escape=>levelContent({view:{data,art,sounds,playHints,playerColor},portable:true},escape),player==='quest'?'questroads':genreOf(data),opening);
}

// Open a new level with the held and moving actions linked to the same
// immutable take. No level or additional take is saved by this preview.
function startingActions(drawing,move,rest){
  const actor={idle:drawing,run:null,jump:null,fall:null};
  if(move===null)return actor;
  const photo=takePart(drawing);
  if(!photo||photo.pose||!['run','jump','fall'].includes(move)||!/^([1-9]|[1-3][0-9]|4[0-8])$/u.test(rest))
    throw new StudioError('Pick a movement and a standing pose from the same take.');
  return {...actor,idle:takeKey(photo.id,photo.key,Number(rest)),[move]:drawing};
}

function levelArt(store,p,saved,libraryFiles){
  return saved.genre==='quest'?travelerArt(store.actors,p,saved.questCast):
    gameArt(store,p,saved.actor,libraryFiles);
}

export async function readyCourse(store,p,id,libraryFiles,check){
  const take=store.levels.open(p,id);
  const art=await levelArt(store,p,take,libraryFiles);
  const sounds=await gameSounds(store,p,take,libraryFiles,check);
  return {...take,art,sounds};
}

export async function serveLevel([,p,id,action,before],tools){
  const {request,response,store,query,page,render,reply,formData,check}=tools;
  const project=store.project(p),book=store.levels,workflow=query.get('from');
  if(id&&!action&&!before&&query.size===1&&query.has('castReplies'))
    return serveEnsemble(tools,p,book.open(p,id),query.get('castReplies'));
  if(!id&&!before&&query.size===1&&query.has('replyAudio'))return projectVoice(p,query.get('replyAudio'),tools);
  if(!id&&!before&&request.method==='GET'&&query.size===1&&query.get('mixes')==='1')
    return reply(response,{catalog:cueChoices(store,p).catalog});
  if(!id&&!before&&query.size===1&&query.has('tryTeams'))return serveRun(p,project,tools);
  if(!id&&!before&&request.method==='GET'&&query.size===1&&query.has('questStories'))
    return reply(response,book.stories.choices(p,query.get('questStories')));
  if(!id&&!before&&request.method==='GET'&&query.size===1&&query.has('questPlayers'))
    return reply(response,questPlayers(store.actors,p,query.get('questPlayers')));
  const decision=query.get('decision');
  const role=query.get('role');
  const performer=query.get('performer');
  const withActor=query.size===4&&query.get('genre')==='quest'&&questRoles.includes(role)&&performer!==null;
  const planned=(query.size===2||withActor)&&query.has('piece')&&query.has('genre');
  const cast=query.get('cast');
  if(!id&&!before&&query.size===1&&(query.has('designer')||query.has('actions')||query.has('morePlayers')||
    workflow!==null&&request.method==='GET'&&store.workflows.open(p,workflow).plan.key==='sprites'))
    return servePlayer(p,project,tools);
  const genre=query.get('genre'),pitch=query.get('idea')==='1',drawing=query.get('drawing');
  const move=query.get('move'),rest=query.get('rest');
  const movement=query.size===3&&move!==null&&rest!==null&&drawing!==null;
  const trial=!!id&&!action&&!before&&request.method==='GET'&&query.size===1&&(query.has('trySetting')||query.has('recast'));
  const fromCanvas=!id&&!action&&!before&&request.method==='GET'&&query.has('lines')&&
    query.size===1+Number(genre!==null)+Number(query.has('playTest'));
  const rehearsal=!id&&!action&&!before&&request.method==='GET'&&query.size===2&&
    query.has('rehearsal')&&query.has('genre');
  if(query.size&&!trial&&!fromCanvas&&!rehearsal&&(request.method!=='GET'||id||before||
    !movement&&!planned&&(query.size!==1||!pitch&&workflow===null&&drawing===null&&cast===null&&decision===null&&!['stealth','shooter','life','voxel','quest'].includes(genre))))
    throw new StudioError('Start from a supported level, workflow or saved version.');
  if(action==='crew'){
    if(request.method!=='POST')throw new StudioError('Prepare a team from a saved level.',405);
    const {data}=await formData(request,16384,['data']);
    let body;
    try{body=JSON.parse(data);}catch{throw new StudioError('Check the team request.');}
    check();
    const entry=planTeam(store,p,id,body);
    return reply(response,{id:entry.id,version:entry.version},201);
  }
  if(action==='scenery.glb'||action==='set')return levelModel(p,id,action,tools);
  if(action==='course.zip'){
    if(request.method!=='GET')throw new StudioError('Download the kit from a saved level.',405);
    const take=await readyCourse(store,p,id,tools.libraryFiles,check);
    const {art,sounds}=take;
    return downloadCourse(response,take,await platformHTML(take.data,art,sounds,take.playHints,take.color),check);
  }
  if(action)return releaseGame(p,id,action,tools,{game:async saved=>platformHTML(saved.data,
    await levelArt(store,p,saved,tools.libraryFiles),await gameSounds(store,p,saved,tools.libraryFiles,check),saved.playHints,saved.color),book,filename:'GameBrain-level.html'});
  if(request.method==='GET'){
    if(before)return reply(response,book.page(p,Number(before)));
    const canvas=fromCanvas?playSuggestions(store.missions,p,query.get('lines'),genre,query.get('playTest')):null;
    const start=canvas?.starter??(rehearsal?levelSetup(genre,canvasBrief(store,p,query.get('rehearsal'))):planned?fromPiece(store,p,query.get('piece'),'levels',genre):
      pitch?levelStart(store.studioIdea(p),project.media):null);
    const view=book.view(p,id,workflow,decision===null?(canvas?.genre??start?.genre??genre??'scroll'):'quest');
    if(canvas)view.canvas=canvas;
    if(rehearsal||canvas?.starter)view.rehearsalSource=true;
    if(decision!==null)view.proposed=book.stories.preview(p,decision);
    if(view.saved?.scenePin)view.origin=book.stories.context(p,view.saved.scenePin);
    if(start){view.data=start.data;view.hints=start.labels;view.back=start.back;}
    if(id)view.back=store.production.work.back(p,'level',id,query.get('trySetting'),query.get('recast'));
    if(genreOf(view.data)==='quest'){
      const castForQuest=withActor?Object.fromEntries(questRoles.map(key=>[key,key===role?store.actors.open(p,performer).id:null])):view.saved?.questCast;
      view.travelers=questPlayers(store.actors,p,'start',castForQuest,view.back?.recast?.take);
    }
    if(genreOf(view.data)==='scroll'){
      const first=cast!==null?store.players.open(p,cast).actor:drawing===null?null:readActor(p,'scroll',startingActions(drawing,move,rest),store.cels,store.lightTakes);
      view.casting=castingOptions(store,p,view.saved?.actor??first);
      view.casting.sets=store.players.choices(p);
      if(move)view.casting.focus=move;
      view.fromDrawing=!!first;
    }
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'"+(view.saved?.genre==='quest'&&tools.libraryFiles?"; media-src 'self'":""));
    if(!view.rehearsalSource)view.projectColor=levelColor(store.looks.current(p));
    const saved=view.saved?.id;
    if(saved)view.direction=levelBrief(view.saved);
    if(saved&&view.saved.genre==='quest')view.replyDirection=levelBrief(view.saved,true);
    view.built=saved?book.built(p,saved):null;
    view.canBuild=!!tools.webBuilds;
    view.canPin=!!tools.libraryFiles;
    if(view.canPin&&genreOf(view.data)==='quest')
      response.setHeader('Permissions-Policy','microphone=(self), camera=(), display-capture=()');
    if(tools.libraryFiles||view.saved?.sounds)view.cueDeck=cueChoices(store,p,view.saved);
    view.model=saved?store.library.levelSets.source(p,saved):null;
    return page(response,render({project,view}));
  }
  if(request.method!=='POST'||id||before)throw new StudioError('Save a draft in Level Studio.',405);
  const {data}=await formData(request,49152,['data']);
  let body;
  try{body=JSON.parse(data);}catch{throw new StudioError('Check the level settings.');}
  if(body?.actor)await gameArt(store,p,readActor(p,genreOf(body.data),body.actor,store.cels,store.lightTakes),tools.libraryFiles);
  check();
  const saved=store.production.work.keep(p,'level',body,(data,token)=>book.save(p,data,token));
  return reply(response,{id:saved.id,version:saved.version},201);
}
