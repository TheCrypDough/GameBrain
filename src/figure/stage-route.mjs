import {openingSetup} from '../option-setups.mjs';
import {levelReturn} from '../levels/film-return.mjs';
import {roles as questRoles} from '../quest/costume.mjs';
import {questMark} from '../quest/film.mjs';
import {places as questPlaces} from '../quest/track.mjs';
import {randomUUID} from 'node:crypto';
import {canConsultSpecialists} from '../specialist-roster.mjs';
import {studioWorkReview} from '../creative-review.mjs';
import {siteFor} from './stage-site.mjs';
import {sceneRead} from './stage-reading-route.mjs';
import {serveTable} from './inside-table-route.mjs';
import {cameraSource,downloadPerformance} from './stage-blender.mjs';
import {downloadFilm} from './film-download.mjs';
import {previewLine} from './inside-line-audio.mjs';
import {loadVoice,stageAudio} from './stage-audio.mjs';
import {inviteInside,sceneCrew,buildTeam} from './inside-crew.mjs';
import {buildInside,sceneMaterials,playRecord,saveRehearsal,creditedRehearsal} from './inside-save.mjs';
import {stageStory,blockingFor} from './stage-story.mjs';
import {firstPlay} from './inside-rules.mjs';
import {fromPiece} from '../production/starters.mjs';
import {filmFitting} from './film-fitting.mjs';
import {fromOpening} from '../worlds/blocking.mjs';
import {stageSetup,stageStart} from './pitch.mjs';
import {canvasBrief} from '../canvas-brief.mjs';
import {loadStageModel,stageSources,movementFor} from './stage-glb.mjs';
import {artwork} from '../motion/artwork.mjs';
import {voiceProviders} from '../voice-runner.mjs';
import {StudioError} from '../studio-fields.mjs';
import {finishCameraMovie} from './shot-route.mjs';
import {avatarFor,pieceFor,plateFor,coverage,shot} from './stage.mjs';

async function speech(p,board,{request,response,store,query,formData,check,reply,libraryFiles,pinRender,reviewMedia}){
  const read=job=>{
    const sheet=store.screenplays.dialogue(p,board,job);
    if(!sheet?.current)throw new StudioError('Open a board from the current screenplay choice.',409);
    return sheet;
  };
  if(request.method==='GET')return reply(response,read(query.get('reading')));
  if(request.method!=='POST')throw new StudioError('Use the voice controls.',405);
  if(!pinRender||!libraryFiles||!reviewMedia)throw new StudioError('Enable local voice and Library storage first.',409);
  const {cue,job}=await formData(request,512,['cue','job']);
  const verify=()=>{
    check();
    const row=read(job).lines.find(line=>line.cue===cue)?.takes.find(v=>v.job===job);
    if(!row)throw new StudioError('Choose an audition of this exact line.',409);
    const review=store.missions.auditions.read(p,row.mission);
    if(review.request.scriptCue!==cue||review.takes[row.pick]?.id!==job||!review.script?.current)
      throw new StudioError('Reopen the original audition.',409);
    return row;
  };
  const selected=verify();
  const take=store.content.voiceTake(p,job);
  const saved=await pinRender(p,job,take.audio,{title:take.title,label:'Voice take',
    credit:take.voice.name,tool:voiceProviders[take.voice.provider]},undefined,pin=>{
      verify();
      return pin;
    });
  return reply(response,{version:saved.versionId,speech:!!store.filmStage.articulation(p,saved.versionId),label:take.title+' · '+selected.voice});
}

// Used for private navigation only. Leave the selected text and approvals
// out of player settings, public builds and briefs sent to a crew.
function sources(store,p,board){
  const origin=board&&store.chapterFilms.origin(p,board,1);
  if(!origin)return;
  const {choice,script}=origin;
  const pin=choice?store.storyLab.open(p,choice.take).passage:origin.standalone?null:origin;
  return {script,choice,pin};
}

export async function serveFilmStage([,p,take,id,inside],tools){
  const {request,response,store,query,formData,page,render,reply,filmPrinter,libraryFiles,check}=tools;
  const project=store.project(p),shots=store.filmStage;
  if(!take&&!id&&query.has('speech')&&(query.size===1||query.size===2&&request.method==='GET'&&/^[0-9a-f]{64}$/u.test(query.get('reading'))))
    return speech(p,query.get('speech'),tools);
  const record=id?shots.open(p,take,id):null;
  if(inside){
    if(record&&request.method==='GET'&&query.size===1&&query.has('godot'))
      return downloadFilm(tools,p,key=>playRecord(store,p,record,key),false);
    if(query.has('reading'))return serveTable(tools,p,record,'read');
    if(['cast','table','keep'].includes(query.get('audio')))return serveTable(tools,p,record,query.get('audio'));
    if(record?.cast.length===2&&query.size===1&&query.get('audio')==='line'&&request.method==='POST')return previewLine(tools,p);
    if(record?.cast.length===2&&query.size===1&&query.get('audio')==='list'&&request.method==='GET')
      return reply(response,{rows:libraryFiles?shots.voices(p):[]});
    if(record&&request.method==='POST'&&query.size===1&&query.get('crew')==='prepare')return inviteInside(tools,p,record);
    if(record&&request.method==='POST'&&query.size===1&&query.get('rehearsal')==='save')return saveRehearsal(tools,p,record);
    if(record&&request.method==='POST'&&!query.size)return buildInside(tools,p,record);
    if(request.method!=='GET'||!record||query.size&&!(query.size===1&&(query.has('revision')||query.has('rehearsal')||query.has('crew')||query.has('conversation')||query.has('table')||query.get('cast')==='recent')))
      throw new StudioError('Open a saved Film stage scene.',404);
    if(query.has('cast'))return reply(response,{rows:store.workflowOutputs.castChoices(p)});
    const team=query.has('crew')?sceneCrew(store,p,record,query.get('crew')):null;
    const working=query.has('rehearsal')?shots.rehearsals.open(p,id,query.get('rehearsal')):null;
    const previous=query.has('revision')?playRecord(store,p,record,query.get('revision')):null;
    const decision=working?.decision??previous?.decision;
    const story=decision?stageStory(store.storyLab,p,decision,true):undefined;
    const base='/studio/projects/'+p,url=base+'/actors/'+take+'/stage';
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self' blob:; img-src blob:; media-src 'self'");
    const pack=tools.webBuilds?{previous,media:sceneMaterials(record),recent:shots.interactive(p,take,id)}:null;
    const table=query.has('table')?store.missions.auditions.table.review(p,record,query.get('table')):null;
    const matching=query.get('conversation');
    if(matching!==null&&(!matching||record.cast.length!==2))throw new StudioError('Choose a two-person scene first.',404);
    const speaker=matching??team?.speaker??working?.speaker??previous?.speaker;
    const castChoices=record.cast.length===2?store.workflowOutputs.castChoices(p,speaker):[];
    const settings=team?.settings??working?.settings??previous?.settings??firstPlay(record.plan);
    if(table){settings.slot=table.slot;settings.talk=table.talk;}
    if(matching)settings.talk={...castChoices[0].words,gate:'none'};
    const source=sources(store,p,shots.boardFor(p,id)?.board);
    for(const slot of ['a','b']){
      const avatar=record.plan[slot].avatar;
      if(avatar&&shots.hasControls(p,avatar.version)){
        movementFor(avatar,await loadStageModel(shots,p,libraryFiles,avatar.version));
        check();
      }
    }
    return page(response,tools.insidePage({base,url,record,source,pack,working,story,fromRevision:previous?.decision?previous.id:undefined,drafts:shots.rehearsals.list(p,id),
      team:team??buildTeam(creditedRehearsal(working)??previous),settings,castChoices,speaker,
      lines:team?.lines??working?.lines??previous?.lines,tableId:table?.id}));
  }
  if(record&&query.has('readLines'))return sceneRead(tools,p,record,query.get('readLines'));
  if(record&&request.method==='POST'&&query.size===1&&query.get('export')==='blender')
    return downloadPerformance(tools,p,record);
  let lead=record?.cast[0]??(take?shots.performer(p,take):shots.standIn('a'));
  if(request.method==='GET'){
    if(query.size===1&&!id){
      if(query.has('voice')){
        const bytes=await loadVoice(shots,p,libraryFiles,query.get('voice'));
        check();
        const timing=shots.articulation(p,query.get('voice'));
        if(timing)response.setHeader('X-GameBrain-Mouth',timing);
        response.setHeader('Content-Type','application/octet-stream');
        response.setHeader('Cache-Control','private, no-store');
        response.setHeader('Content-Disposition','attachment; filename="line.pcm"');
        return response.end(bytes);
      }
      if(query.has('model')){
        const item=await loadStageModel(shots,p,libraryFiles,query.get('model'));
        check();
        response.setHeader('Content-Type','model/gltf-binary');
        response.setHeader('Content-Disposition','attachment; filename="stage.glb"');
        return response.end(item.bytes);
      }
      if(query.has('outdoors'))return reply(response,shots.history(p,take,Number(query.get('outdoors')),false,true));
      if(query.has('spoken'))return reply(response,shots.history(p,take,Number(query.get('spoken')),true));
      if(query.has('history'))return reply(response,shots.history(p,take,Number(query.get('history'))));
      if(query.has('cast'))return reply(response,store.actors.page(p,Number(query.get('cast'))));
      if(query.has('performer')){
        const who=query.get('performer');
        return reply(response,who==='stand-in'?shots.standIn('b'):shots.performer(p,who));
      }
    }
    let plan=record?.plan??coverage(false,lead.data.light);
    let panel='camera',team=null,start=null,fitting=null,standby=null,finishTest=null,actingTest=null,advice=null;
    let match=null,recent=null,guest=null,story;
    let reference=id?shots.boardFor(p,id):null;
    if(record&&(query.has('finish')||query.has('acting'))&&query.size===1+Number(query.has('discussion'))){
      const acting=query.has('acting');
      const trial=acting?store.stageDirection.acting(p,query.get('acting'),query.get('discussion')):
        store.stageDirection.finishes(p,query.get('finish'),query.get('discussion'));
      if(trial.id!==id||trial.take!==take)throw new StudioError('Return to the saved frame for this comparison.',404);
      trial.draft=studioWorkReview(store,p,trial.subject);
      const scope=store.missions.scope(p),{runner}=tools;
      if(canConsultSpecialists(scope)&&typeof runner.validateTask==='function'&&
        (runner.specialistTextConfigured??runner.localTextConfigured)!==false)
        trial.access={scope:scope.id,auto:scope.mode==='yolo',request:randomUUID()};
      if(acting){actingTest=trial;panel='voices';}
      else{finishTest=trial;panel='look';}
    }else if(take&&!id&&query.size===1&&query.has('fitting')){
      const selected=query.get('fitting');
      const record=selected.length===36?store.looks.open(p,selected):null;
      const trial=filmFitting(lead,record?'project':selected,record);
      if(!trial)throw new StudioError('Choose a Film stage look from Performance Studio.');
      plan=trial.plan;
      fitting={label:trial.label,tip:trial.tip};
      panel='look';
    }else if(!take&&!id&&query.has('board')&&query.size===1+Number(query.has('match'))){
      const initial=shots.fromBoard(p,query.get('board'));
      plan=initial.plan;
      reference=initial.source;
      recent=shots.history(p).rows;
      if(query.has('match')){
        ({lead,standby,plan,match}=shots.matched(p,reference,query.get('match')));
      }else standby=shots.standIn('b');
    }else if(!take&&!id&&query.size===1&&query.has('conversation')){
      guest=store.workflowOutputs.speaker(p,query.get('conversation'));
      guest.scenes=shots.history(p,null,undefined,false,false,true).rows;
      standby=shots.standIn('b');
      plan=coverage(true,lead.data.light);
    }else if(!take&&!id&&(query.has('firstShot')||query.has('playScene'))){
      const play=query.has('playScene'),use=query.getAll('use');
      const selection=query.has('team')?{team:query.get('team'),use}:undefined;
      if(query.size!==(selection?2+use.length:1))throw new StudioError('Choose a single staging proposal.');
      const opening=fromOpening(store,p,query.get(play?'playScene':'firstShot'),play,selection);
      ({plan,start,story}=opening);
      lead=shots.standIn('a',opening.a);
      if(opening.b)standby=shots.standIn('b',opening.b);
    }else if(!take&&!id&&query.size===1&&query.has('decision')){
      story=stageStory(store.storyLab,p,query.get('decision'));
      plan=blockingFor(story);
    }else if(!id&&!take&&query.has('lines')&&query.size===1+Number(query.has('opening'))){
      advice=store.missions.canvasLines(p,query.get('lines'),'scene');
      if(advice.option||query.has('opening')){
        advice.take={type:'film',frame:0,...openingSetup(advice,query.get('opening')??'cues')};
      }
      if(advice.take?.type==='film'){
        const {plan:initial,a,b,frame}=advice.take;
        plan=initial;
        lead=shots.standIn('a',a);
        if(b)standby=shots.standIn('b',b);
        advice.frame=frame;
      }
    }else if(!id&&!take&&query.size===1&&query.has('rehearsal')){
      const {plan:initial,a,b,labels}=stageSetup(canvasBrief(store,p,query.get('rehearsal')));
      plan=initial;start={labels,canvas:true};
      lead=shots.standIn('a',a);
      if(b)standby=shots.standIn('b',b);
    }else if(!id&&query.size===1&&(!take&&query.has('idea')||query.has('startPiece'))){
      const {plan:initial,a,b,...hints}=query.has('startPiece')?fromPiece(store,p,query.get('startPiece'),'stage'):
        stageStart(store.studioIdea(p),project.media,query.get('idea'));
      plan=initial;start=hints;
      if(!take)lead=shots.standIn('a',a);
      if(b)standby=shots.standIn('b',b);
    }else if(!take&&query.size===1&&query.has('crew')){
      team=store.stageDirection.destination(p,query.get('crew'));
      if(team.team==='scouting')panel='set';
      if(team.team==='dubbing')panel='voices';
      if(team.team==='soundscape')panel='cues';
      if(team.link){
        const {take:source,scene}=team.link;
        response.writeHead(303,{Location:'/studio/projects/'+p+'/actors/'+source+'/stage/'+scene+'/crew/'+team.id});
        return response.end();
      }
    }else if(!id&&query.size===1&&query.has('landscape')){
      plan.site=siteFor(store.landscapes.open(p,query.get('landscape')));
      plan.set='location';
      panel='set';
      for(const shot of plan.shots){shot.focus='deep';shot.lens=28;}
    }else if(!take&&query.size===1+Number(query.has('role'))+Number(query.has('stop'))&&query.has('level')){
      const level=store.levels.open(p,query.get('level'));
      if(query.has('role')){
        const role=query.get('role'),cast=level.questCast;
        if(!questRoles.includes(role)||!cast?.[role])
          throw new StudioError('Choose a cast member assigned to this saved quest.',404);
        lead=shots.performer(p,cast[role]);
        const candidates=role==='keeper'?[cast.maker,cast.envoy]:[cast.ally,cast.keeper];
        const partner=candidates.find(id=>id&&id!==lead.id);
        if(partner)standby=shots.performer(p,partner);
        plan=coverage(!!standby,lead.data.light);
      }
      const source=store.library.levelSets.source(p,level.id);
      if(!libraryFiles||!source?.pinned)throw new StudioError('Pin this level as a set before opening a scene.',409);
      shots.model(p,source.version);
      plan.piece={...pieceFor(source.version),...JSON.parse(source.placement),yaw:0,shadow:false};
      if(query.has('stop')){
        const stop=questPlaces.indexOf(query.get('stop'));
        if(level.genre!=='quest'||stop<0)throw new StudioError('Choose a place in the saved quest.',404);
        Object.assign(plan.piece,questMark(level.data,stop,!!standby));
      }
      plan.set='studio';
      for(const shot of plan.shots){shot.focus='deep';shot.lens=28;shot.move='fixed';}
      panel='model';
    }else if(!take&&query.size===1&&(query.has('performance')||query.has('gesture'))){
      const item=query.has('performance')?store.library.performanceModel(p,query.get('performance')):
        store.library.gestureModel(p,query.get('gesture'));
      const model=await loadStageModel(shots,p,libraryFiles,item.version_id);
      check();
      const frames=Math.round((model.controller?.greet.seconds??model.firstSeconds)*24);
      if(!model.controller&&model.count!==1||frames<48||frames>192)throw new StudioError('Choose a two to eight second performance.',409);
      plan.a.avatar={...avatarFor(item.version_id),motion:model.controller?.greet.action??1};
      plan.a.finish='hold';
      plan.shots=[{...shot('stage',frames),size:'room'}];
      panel='cast';
    }else if(!take&&query.size===1&&(query.has('character')||query.has('piece'))){
      const asset=shots.model(p,query.get('character')??query.get('piece'));
      if(query.has('piece')){plan.piece=pieceFor(asset.id);panel='model';}
      else{plan.a.avatar=avatarFor(asset.id);panel='cast';}
    }else if(!take&&!id&&query.has('background')&&(query.size===1||query.size===2&&query.has('framing'))){
      const image=store.motion.images(p).find(v=>v.id===query.get('background'));
      if(!image)throw new StudioError('Pin the background image in this project first.',409);
      plan.set='photo';plan.plate=plateFor(image.id);panel='set';
      if(query.has('framing')){
        const spec=/^(flat|sphere)\.([1-9]\d{1,2})\.(eye|high|low)\.(-?\d{1,2})$/u.exec(query.get('framing'));
        if(!spec||+spec[2]<14||+spec[2]>200||Math.abs(+spec[4])>45||spec[1]==='flat'&&+spec[4]!==0)
          throw new StudioError('Choose a valid lens and background.');
        Object.assign(plan.plate,{mode:spec[1],zoom:100,tilt:+spec[4]});
        plan.shots=[{...shot('stage',120),size:'room',focus:'deep',lens:+spec[2],height:spec[3]}];
      }
    }else if(record&&query.size===1&&query.has('recast')){
      panel='cast';
    }else if(query.size&&!(record&&query.size===1&&query.has('trySetting')))throw new StudioError('Open a scene from the original performance.');
    if(libraryFiles?.retainRecording)response.setHeader('Permissions-Policy','microphone=(self), camera=(), display-capture=()');
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; worker-src 'self'; connect-src 'self' blob:; img-src blob:; media-src 'self'");
    const levels=new Map(store.library.levelSets.pinned(p).map(level=>[level.version,level]));
    const models=libraryFiles?shots.models(p).map(item=>({...item,level:levels.get(item.id)})):[];
    const locations=store.landscapes.history(p).rows.map(row=>store.landscapes.open(p,row.id));
    if(plan.site&&!locations.some(v=>v.id===plan.site.id))locations.unshift(store.landscapes.open(p,plan.site.id));
    const sites=locations.map(({id,title,version,data})=>({id,title,version,site:siteFor({id,data})}));
    const back=start?.back??store.production.work.back(p,'scene',id,query.get('trySetting'),query.get('recast'));
    return page(response,render({project,lead,record,back,reference,story,fitting,source:sources(store,p,reference?.board),plan,panel,match,recent,guest,finishTest,actingTest,
      game:project.media==='game'&&libraryFiles&&tools.webBuilds&&levelReturn(store,p,record,levels.get(record?.plan.piece?.version)?.take),
      blender:record&&{source:cameraSource(p,record),native:!!tools.performanceExporter,media:sceneMaterials(record,undefined,true)},
      drafts:shots.rehearsals.list(p,id),
      script:reference?store.screenplays.dialogue(p,reference.board):null,
      plays:record&&reference?store.screenplays.stagePlays(p,reference.board,store.storyLab):null,team,models,start,advice,standby,sites,
      canPin:!!libraryFiles?.retainGeneratedSet,recordable:!!libraryFiles?.retainRecording,
      voices:libraryFiles?shots.voices(p):[],
      plates:libraryFiles?store.motion.images(p).map(({id,title,label})=>({id,title,label})):[],
      look:store.looks.current(p),roles:store.actors.page(p),history:shots.history(p,lead.id,undefined,team?.team==='dubbing',team?.team==='scouting'),
      actingHistory:record?.plan.sound?store.stageDirection.actingHistory(p,take,id):[],
      finishHistory:record?store.stageDirection.finishHistory(p,take,id):[],
      assignments:id?store.stageDirection.recent(p,take,id):[],chosen:id?store.stageDirection.chosen(p,take,id):null,
      printing:!!(filmPrinter?.ready&&filmPrinter.stage&&libraryFiles),
      film:id&&libraryFiles?shots.find(p,take,id):null}));
  }
  if(request.method!=='POST'||query.size)throw new StudioError('Use the scene controls on the film stage.',405);
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The stage has disconnected.',409);
  }
  if(!id){
    // The longest camera return has 576 frames of ten URL-encoded numbers each.
    const {data}=await formData(request,192*1024,['data']);
    let body;
    try{body=JSON.parse(data);}catch{throw new StudioError('Check the scene and its shots.');}
    await stageSources(shots,p,libraryFiles,body?.plan);
    if(body?.plan?.sound||body?.plan?.cues)await stageAudio(shots,p,libraryFiles,body.plan.sound,null,null,body.plan.cues);
    if(body?.plan?.plate)await artwork(store.motion,p,libraryFiles,body.plan.plate.version);
    current();
    const saved=store.production.work.keep(p,'scene',body,(data,token)=>shots.saveDirection(p,take,data,token));
    return reply(response,saved,201);
  }
  return finishCameraMovie(tools,{p,take,id,current,shots,record,stage:true});
}
