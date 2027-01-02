import {matchReport} from '../rooms/camera-review.mjs';
import {titleReport} from '../bloodshot/lettering-review.mjs';
import {drillReport} from '../bloodshot/print-review.mjs';
import {editShortcut} from './edit-shortcut.mjs';
import {sets} from '../set-lab/plan.mjs';
import {setGlb} from '../set-lab/model.mjs';
import {offlineTiming} from '../exposure/portable.mjs';
import {serveShot} from '../exposure/shot-route.mjs';
import {newGame} from '../rule-lab/new-game.mjs';
import {serveChallenge} from '../rule-lab/play-route.mjs';
import {preciseJob} from './precise.mjs';
import {sendTiming} from './timing-kit.mjs';
import {openTiming} from './timing-page.mjs';
import {serveVisitor} from '../figure/visit-route.mjs';
import {guideMeeting,meetingPreview} from './meeting.mjs';
import {meetingLog} from './conversation.mjs';
import {sendSheet} from './sheet.mjs';
import {draftStep,lineupView} from './lineup-route.mjs';
import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {cutChoices} from '../levels/intercut.mjs';
import {placementDesk} from '../levels/compare-cuts.mjs';
import {sourceParts,selectedParts,sourceKey} from './handoff.mjs';
import {downloadKit} from './dialogue-export.mjs';
import {teamLimits} from './producer-store.mjs';
import {handoffSpace} from './transfers.mjs';
import {choiceFields,lockLimit,canRepeat,triples} from './decisions.mjs';
import {workflows} from './workflows.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {suggestConnections} from './connections/suggest.mjs';
import {describeRoute} from './production-route.mjs';
import {briefLimit,suggest,workflowCatalog} from './suggest.mjs';

const crewReports={'camera-advice':matchReport,'title-advice':titleReport,'print-playtest':drillReport};
let catalog;
function invalid(){
  throw new StudioError('Open a workflow from this project.');
}

export async function serveWorkspace([,p,section,action,outputId,kit],tools){
  const {request,response,store,capabilities,query,page,render,reply,check,formData,council}=tools;
  const project=store.project(p),book=store.workflows;
  if(section==='challenge'){
    if(action)invalid();
    return newGame(project,tools);
  }
  if(['play-rules','rules.html','rules.zip','rules-build','play-review','play-replay'].includes(action))return serveChallenge(project,section,action,tools);
  const report=Object.keys(crewReports).find(key=>query.has(key));
  if(report){
    const read=crewReports[report];
    if(request.method!=='GET'||action||query.size!==1||query.get(report)!=='1'||
      !/^[a-f0-9-]{36}$/u.test(section))invalid();
    check();
    return reply(response,read(book.details(p,section)));
  }
  if(action==='set.glb'){
    if(query.size||request.method!=='POST'||!/^[a-f0-9-]{36}$/u.test(section))invalid();
    check();
    const {key}=book.exposure.inspect(p,section);
    if(!Object.hasOwn(sets,key))invalid();
    const {data}=await formData(request,4096,['data']);
    let settings;
    try{settings=JSON.parse(data);}catch{invalid();}
    check();
    let content;
    try{content=setGlb(key,settings);}catch{throw new StudioError('Use valid controls for the current set.');}
    check();
    response.setHeader('Cache-Control','private, no-store');
    response.setHeader('Content-Type','model/gltf-binary');
    response.setHeader('Content-Disposition','attachment; filename="GameBrain-Set.glb"');
    response.setHeader('Content-Length',content.length);
    return response.end(content);
  }
  if(action==='timing.html'){
    if(query.size||request.method!=='GET'||!/^[a-f0-9-]{36}$/u.test(section))invalid();
    check();
    if(Object.hasOwn(sets,book.exposure.inspect(p,section).key))invalid();
    const content=Buffer.from(await offlineTiming());
    check();
    response.setHeader('Cache-Control','private, no-store');
    response.setHeader('Content-Type','text/html; charset=utf-8');
    response.setHeader('Content-Disposition','attachment; filename="GameBrain-Motion.html"');
    response.setHeader('Content-Length',content.length);
    return response.end(content);
  }
  if(action==='rules'||action==='exposure'){
    const bookForStudy=action==='rules'?book.rules:book.exposure;
    if(!['GET','POST'].includes(request.method)||!/^[a-f0-9-]{36}$/u.test(section))invalid();
    if(action==='exposure'&&query.has('shot'))return serveShot(p,section,tools);
    if(action==='exposure'&&request.method==='GET'&&query.size===1&&query.get('pictures')==='1'){
      check();
      if(!capabilities.library||Object.hasOwn(sets,bookForStudy.inspect(p,section).key))invalid();
      response.setHeader('Cache-Control','private, no-store');
      return reply(response,{pins:store.motion.images(p).map(({id,title,label,credit,rights})=>
        ({id,title,label,credit,rights}))},200);
    }
    const history=query.size===1&&query.get('history')==='1';
    if(query.size&&(request.method!=='GET'||!history&&
      (query.has('pair')===query.has('proposal')||query.size!==1+Number(query.has('answer')))))invalid();
    check();
    response.setHeader('Cache-Control','private, no-store');
    if(request.method==='POST'){
      const {data}=await formData(request,16384,['data']);
      let body;
      try{body=JSON.parse(data);}catch{invalid();}
      check();
      if(body?.kind==='edit-preview')return reply(response,book.edits.inspect(p,section,action,body),200);
      if(body?.kind==='edit-fields')return reply(response,book.edits.fields(p,section,action,body),200);
      if(body?.kind==='edit-request')return reply(response,book.edits.save(p,section,action,body),201);
      if(body?.kind==='study-preview')return reply(response,book.comparisons.preview(p,section,action,body),200);
      if(body?.kind==='study-crew')return reply(response,book.comparisons.save(p,section,action,body),201);
      if(action==='rules'){
        if(!body||typeof body!=='object'||Array.isArray(body))invalid();
        const {production=null,...trial}=body;
        const result=store.production.work.keepRules(p,production,trial.request,token=>
          bookForStudy.save(p,section,trial,token),section);
        return reply(response,result,201);
      }
      return reply(response,bookForStudy.save(p,section,body),201);
    }
    const study=bookForStudy.inspect(p,section);
    if(action==='rules')study.origin=store.production.work.back(p,'rules',section);
    study.comparisons=book.comparisons.list(p,section,action);
    study.proposals=book.edits.list(p,section,action);
    if(query.has('proposal'))Object.assign(study,book.edits.restore(p,section,action,query.get('proposal'),query.get('answer')));
    if(query.has('pair'))study.reopen=book.comparisons.open(p,section,action,query.get('pair'),query.get('answer'));
    if(history)study.reopen=book.choices.history(p,study,action);
    if(study.reopen&&query.has('answer'))study.offers=book.choices.offers(study.reopen,
      query.has('proposal')?'proposal':'pair',query.get('answer'));
    if(action==='exposure')study.library=capabilities.library;
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'");
    return page(response,render({project,[action==='rules'?'ruleLab':'exposure']:study}));
  }
  const relay=query.get('reply');
  if(relay!==null&&(section||request.method!=='GET'||query.size!==3||!query.has('from')||!query.has('solo')||
    !/^(?:[a-f0-9-]{36}\.){2}[a-f0-9]{64}$/u.test(relay)))invalid();
  if(kit==='meet'||kit==='meet-team'||kit==='meet-build'||kit==='meet.html')return serveVisitor(project,section,outputId,kit,tools);
  if(query.has('timing')){
    const ref=query.get('timing');
    if(!section||action||query.size!==1||!['GET','POST'].includes(request.method)||!/^[a-f0-9-]{36}$/u.test(section)||
        !/^(?:[a-f0-9-]{36}\.){2}[a-f0-9]{64}$/u.test(ref))invalid();
    check();
    if(request.method==='POST'){
      const {data}=await formData(request,2048,['data']);
      let controls;
      try{controls=JSON.parse(data);}catch{invalid();}
      check();
      const {settings}=openTiming(book,p,section,ref);
      response.setHeader('Cache-Control','private, no-store');
      return sendTiming(response,settings,controls);
    }
    const timing=openTiming(book,p,section,ref);
    response.setHeader('Cache-Control','private, no-store');
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; media-src blob:");
    return page(response,render({project,timing}));
  }
  if(section&&section!=='lineups'&&query.has('directions')){
    const turn=query.get('directions');
    if(query.size!==1||action||request.method!=='GET'||!turn||turn.length!==36)invalid();
    check();
    meetingLog(book.details(p,section,turn),turn,false);
    response.setHeader('Cache-Control','private, no-store');
    return reply(response,store.projectDecisions.context(p).map(({id,title,outcome,direction})=>({id,title,outcome,direction})));
  }
  if(section&&section!=='lineups'&&(query.has('room')||query.has('updates'))){
    const focus=query.get('room')??query.get('updates');
    if(query.size!==1||action||request.method!=='GET'||!focus||focus.length!==36)invalid();
    const details=book.conversationHistory(p,section,focus);
    const conversation=meetingLog(details,focus,tools.dispatch,store.projectDecisions.meetingChoices(p,focus));
    check();
    response.setHeader('Cache-Control','private, no-store');
    if(query.has('updates'))return reply(response,conversation);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'");
    return page(response,render({project,conversation:{...conversation,request:randomUUID()}}));
  }
  function openMeeting(meeting){
    check();
    response.setHeader('Cache-Control','private, no-store');
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'");
    return page(response,render({project,meeting,requestId:randomUUID()}));
  }
  if(query.has('meeting')){
    if(section||query.size!==1||request.method!=='GET')invalid();
    const source=query.get('meeting');
    const prior=source==='1'?null:book.open(p,source);
    return openMeeting({prior});
  }
  if(query.has('proposals')){
    const before=query.get('before'),inline=query.has('read');
    if(section||request.method!=='GET'||query.get('proposals')!=='1'||inline&&query.get('read')!=='1'||
       before!==null&&!/^[a-f0-9-]{36}$/u.test(before)||query.size!==1+Number(inline)+Number(before!==null))invalid();
    check();
    const proposals=book.proposals(p,before);
    if(inline)return reply(response,proposals);
    return page(response,render({project,proposals}));
  }
  if(query.has('lessons')){
    const before=query.get('before'),inline=query.has('read');
    if(section||request.method!=='GET'||query.get('lessons')!=='1'||inline&&query.get('read')!=='1'||
       before!==null&&!/^[1-9]\d{0,15}$/u.test(before)||query.size!==1+Number(inline)+Number(before!==null))invalid();
    const lessons=book.lessons(p,before===null?null:Number(before));
    check();
    if(inline)return reply(response,lessons);
    return page(response,render({project,lessons}));
  }
  let coaching=null;
  if(!section&&!query.size&&request.method==='POST'){
    const {recipient,question,purpose,reference,consult,via}=await formData(request,12288,['recipient','question'],['purpose','reference','consult','via']);
    if(via!==undefined&&(via!=='film-stage'||consult!==undefined||purpose!==undefined||!['platefit','cut','animecut','toonacting'].includes(recipient)))invalid();
    const brief=question.replace(/\r\n?/gu,'\n').trim();
    const one=recipient.startsWith('@');
    const id=one?recipient.slice(1):recipient;
    if(purpose!==undefined&&(!one||!['teach','work','review'].includes(purpose)))invalid();
    const need=purpose==='review'?{type:'review',reference}:null;
    if(need?!preciseJob(need):reference!==undefined)invalid();
    if(!brief||brief.length>briefLimit||/[\x00-\x08\x0b-\x1f\x7f-\x9f]/u.test(brief)||
       !brief.isWellFormed()||!(one?findSpecialist(id):workflows.has(id)))invalid();
    check();
    coaching={brief,solo:one?id:null,job:one?null:id,work:purpose==='work'||!!need,need,via};
    if(consult!==undefined){
      if(consult!=='heads'||need)invalid();
      const guide=guideMeeting(coaching,project.media);
      return openMeeting({guide});
    }
  }
  const step=!section&&query.has('stage')?draftStep(book,p,query):null;
  const key=coaching?.job??step?.key??query.get('job'),parent=query.get('from'),before=query.get('before');
  const production=store.workflowOutputs;
  const carry=!section&&query.size===2&&parent!==null&&(key!==null||query.has('solo'))&&request.method==='POST';
  const comparing=section==='lineups'&&action==='review'&&request.method==='POST';
  if(action&&!comparing&&['catalog','suggest','save','lineups','production','produce','rehearse','transfers','combine','sheets'].includes(section)||outputId&&request.method!=='GET')invalid();
  if(request.method==='GET'||coaching||carry){
    if(section==='rehearse')invalid();
    if(section==='lineups'){
      if(query.has('rehearse')){
        if(query.size!==1)invalid();
        check();
        response.setHeader('Cache-Control','private, no-store');
        return reply(response,store.castRehearsals.preview(p,query.get('rehearse')));
      }
      if((query.has('room')||query.has('replies')||query.has('watch'))&&query.size!==1)invalid();
      if((query.has('call')||query.has('editors'))&&query.size!==1)invalid();
      if(query.has('watch'))return reply(response,store.producer.updates(p,query.get('watch')));
      function editorView(){
        const {lineup,rows}=store.producer.editors(p,query.get('editors'));
        return {lineup,project,capabilities,rows:rows.map(row=>{
          const {entry}=row;
          if(!entry)return row;
          const outputs=production.history(p,entry.id).items;
          const study=!entry.revised&&!book.playReviews.has(entry.id);
          return {...row,latest:outputs[0],more:outputs.length>1,
            rule:study?book.rules.card(entry):null,exposure:study?book.exposure.card(entry):null};
        })};
      }
      const lineups=query.has('editors')?{editors:editorView()}:query.has('call')?{call:{...store.producer.call.open(p,query.get('call'),tools.runner),dispatch:tools.dispatch}}:
        query.has('replies')?{collected:{...book.replies(p,query.get('replies')),council,
        reviews:store.missions.critiques.forLineup(p,query.get('replies'))}}:query.has('room')?{desk:{...store.producer.room(p,query.get('room'),tools.runner),
        parent:book.staff.parent(p,query.get('room'))??book.desk.heads.parent(p,query.get('room')),
        pulse:store.producer.updates(p,query.get('room')),dispatch:tools.dispatch}}:
        lineupView(store,project,query,tools.runner);
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
        "; script-src 'self'; connect-src 'self'");
      return page(response,render({project,lineups,capabilities,requestId:randomUUID()}));
    }
    if(section&&query.size&&(before===null||action||section==='catalog')||action==='decide'||action==='review')invalid();
    if(section==='catalog')return reply(response,catalog??={...workflowCatalog(),teamLimits:teamLimits()});
    if(['suggest','save','production','produce','transfers','combine'].includes(section))invalid();
    if(section==='sheets'){
      if(query.size!==Number(before!==null))invalid();
      return page(response,render({project,sheets:production.shelf(p,before),before,requestId:randomUUID()}));
    }
    if(kit==='brief'){
      const collected=book.sheetBrief(p,section,outputId);
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
        "; script-src 'self'; connect-src 'self'");
      return page(response,render({project,lineups:{collected},capabilities,requestId:randomUUID()}));
    }
    if(kit){
      const output=production.open(p,section,outputId);
      return kit==='kit'?downloadKit(response,output,check):sendSheet(response,output,kit,check);
    }
    const pitch=query.get('idea'),member=query.get('person'),person=coaching?.solo??step?.solo??query.get('solo');
    if((pitch!==null&&query.size!==1+Number(key!==null||person!==null))||(member!==null&&query.size!==1))invalid();
    if(person!==null&&(key!==null||before!==null))invalid();
    const idea=pitch==='1'?store.studioIdea(p)?.body:null;
    if(pitch!==null&&!idea||member!==null&&!findSpecialist(member)||person!==null&&!findSpecialist(person))invalid();
    const keep=query.get('keep');
    if(keep!==null&&(keep!=='1'||!parent||query.size!==2||section))invalid();
    if(!coaching&&query.size!==[key,parent,before,pitch,member,person,keep,relay].filter(k=>k!==null).length||
      key!==null&&!workflows.has(key)||before!==null&&!section&&(!/^[1-9]\d{0,15}$/u.test(before)||key||parent))invalid();
    const details=section?book.details(p,section):null;
    const payload=carry?await formData(request,3072,['turn','selection']):null;
    if(carry){
      check();
      if(payload.turn.length!==36)invalid();
    }
    const [mission,taskId,stamp]=relay?.split('.')??[];
    const origin=parent!==null?book.details(p,parent,mission??payload?.turn??null):null;
    const previous=origin?.entry;
    const copy=!!previous&&!key&&!person;
    if(copy&&previous.plan.meeting?.all)invalid();
    if(keep&&(!copy||!canRepeat(previous.plan)))invalid();
    const confirmed=keep?triples(previous.plan.locks):undefined;
    let parts=origin?sourceParts(origin):[];
    if(relay){
      const source=origin.threads.find(t=>t.mission===mission);
      parts=parts.filter(part=>part.mission===mission&&part.task===taskId&&part.stamp===stamp&&!part.sheet&&
        source?.tasks.some(t=>t.id===taskId&&t.contribution));
      if(!parts.length)throw new StudioError('Reopen this assignment and choose a current proposal.',409);
    }
    let picked=null;
    if(carry){
      const invite=previous?.plan.meeting;
      if(!invite||(person?!(invite.jobs??[]).some(([id])=>id===person):invite.target!==key))invalid();
      const {turn,selection}=payload;
      let refs;
      try{refs=JSON.parse(selection);}catch{invalid();}
      const thread=origin.threads.find(t=>t.mission===turn);
      if(!thread)invalid();
      picked=selectedParts(parts.filter(part=>!part.sheet&&part.mission===turn&&
        thread.tasks.some(task=>task.id===part.task&&task.contribution)),refs).map(sourceKey);
    }
    const solo=person??(copy&&previous.plan.key==='solo'?previous.plan.jobs[0][0]:null);
    const room=store.floor(null,p).rooms.find(r=>r.id===p);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'");
    const editor=['make','sheet'].includes(action)?production.start(p,details,action==='sheet'):null;
    const output=outputId?production.open(p,section,outputId):null;
    if(output?.kind==='trailer')output.footage={
      cuts:capabilities.video?store.content.recentGameCuts(p):[],
      gameplay:capabilities.library?store.trailers.recentFootage(p):[]
    };
    const outputs=details&&!action?production.history(p,section,before):null;
    const reviews=details&&!action?store.missions.critiques.recent(p,section):null;
    const replay=details&&!action?store.replays.focus(p,section,details):null;
    const levels=['scroll','stealth','shooter','life','voxel','quest'].includes(details?.entry.plan.key)&&!action?store.levels.recent(p,section):[];
    const encounters=details?.entry.plan.key==='combat'&&!action?store.encounters.recent(p,section):[];
    const stageDesk=['coverage','staging','dubbing','soundscape','scouting'].includes(details?.entry.plan.key)&&!action?store.stageDirection.desk(p,section):null;
    const takes=details&&!action?store.actors.recent(p,section):[];
    const systems=details?.entry.plan.key==='systems'&&!action?store.systems.recent(p,section):[];
    const lineup=step??(details?book.lineups.locate(p,section):null);
    const recent=!details&&!step&&!solo?book.lineups.history(p).items[0]:null;
    const intercut=details&&!action?cutChoices(details):null;
    if(intercut){
      intercut.revised=details.entry.revised;
      if(!intercut.playback&&!intercut.sceneSet)intercut.desk=placementDesk(store,p,details.entry);
      else if(intercut.playback?.earlier&&intercut.replies.some(turn=>turn.exact)){
        const {mission,stamps}=intercut.playback.earlier;
        const original=cutChoices(book.details(p,intercut.playback.workflow,mission));
        const before=original?.replies.find(row=>row.exact);
        if(before)intercut.prior={voices:before.voices.filter(v=>stamps.includes(v.stamp))};
      }
    }
    const visitTeam=details?.entry.plan.key==='companion'&&!action?store.visits.desk(p,section):null;
    const hasPlayReplay=!!(details&&!action&&book.playReviews.has(details.entry.id));
    const study=details&&!action&&!hasPlayReplay?details.entry:null;
    const editorProposal=study?.plan.need?.type==='edit'?book.edits.summary(p,section):null;
    const shortcut=details&&!action&&!details.entry.revised?
      editShortcut(store.content,p,capabilities,details.entry.plan.brief,details.entry.plan.key):null;
    const view={project,shortcut,handoffOrigin:details?store.producer.reviews.origin(p,section):null,checkOrigin:details?book.fieldChecks.origin(p,section):null,editorProposal,selectedStudy:study?book.choices.card(p,study):null,hasPlayReplay,ruleCard:study?book.rules.card(study):null,
      exposureCard:study?book.exposure.card(study):null,crewOrigin:details?book.collaborations.parent(p,section):null,visitTeam,intercut,...lineup,picked,relay:!!relay,coaching,recent,room,capabilities,key,details,previous,idea,member,solo,copy,parts,confirmed,requestId:randomUUID(),editor,output,outputs,reviews,council,systems,takes,levels,encounters,replay,stageDesk,
      look:store.looks.current(p),history:details?null:book.history(p,before===null?null:Number(before)),before};
    return page(response,render(view));
  }
  if(query.size||request.method!=='POST'||!action&&!['suggest','save','lineups','production','produce','rehearse','transfers','combine'].includes(section)){
    throw new StudioError('Use the workflow controls in your project.',405);
  }
  const {data}=await formData(request,action==='sheet'?1024*1024:action==='make'?600*1024:32768,['data']);
  let body;
  try{body=JSON.parse(data);}catch{invalid();}
  check();
  if(section==='suggest'&&body?.key==='department-call')return reply(response,meetingPreview(body,project.media));
  if(section==='combine')return reply(response,{id:book.combine(p,body).id},201);
  if(section==='transfers'&&body?.kind==='preview-handoff')
    return reply(response,store.producer.reviews.preview(p,body,tools.runner));
  if(section==='transfers'&&body?.kind==='review-handoff')
    return reply(response,store.producer.reviews.decide(p,body,tools.runner),201);
  if(section==='transfers')return reply(response,store.producer.control(p,body));
  if(section==='production')return reply(response,store.producer.prepare(p,body),201);
  if(section==='rehearse')return reply(response,store.castRehearsals.save(p,body),201);
  if(section==='produce'&&body?.kind==='studio-call')return reply(response,store.producer.call.send(p,body,tools.runner),201);
  if(section==='produce')return reply(response,store.producer.submit(p,body,tools.runner),201);
  if(section==='lineups'&&!comparing&&body?.kind==='pattern-save')return reply(response,store.producer.patterns.keep(p,body,tools.runner),201);
  if(section==='lineups'&&!comparing&&body?.kind==='pattern-start')return reply(response,store.producer.patterns.start(p,body,tools.runner),201);
  if(section==='lineups'&&!comparing&&body?.kind==='check-record')return reply(response,book.fieldChecks.record(p,body),201);
  if(section==='lineups'&&!comparing&&body?.kind==='check-respond')return reply(response,book.fieldChecks.respond(p,body),201);
  if(section==='lineups'&&!comparing&&body?.kind==='editor-drafts')return reply(response,store.producer.saveEditorDrafts(p,body),201);
  if(section==='lineups'&&!comparing&&['crew-history','crew-rosters'].includes(body?.kind))
    return reply(response,book.staff.browse(p,body));
  if(section==='lineups'&&!comparing&&body?.kind==='heads-preview')return reply(response,book.desk.heads.preview(p,body));
  if(section==='lineups'&&!comparing&&body?.kind==='heads-save')return reply(response,book.desk.heads.save(p,body),201);
  if(section==='lineups'&&!comparing&&body?.kind==='crew-preview')return reply(response,book.collaborations.preview(p,body));
  if(section==='lineups'&&!comparing&&body?.kind==='desk-preview')return reply(response,book.desk.preview(p,body));
  if(section==='lineups'&&!comparing&&body?.kind==='desk-save')return reply(response,{id:book.desk.send(p,body)},201);
  if(section==='lineups'&&!comparing&&body?.kind==='crew-work')return reply(response,{id:book.collaborations.connect(p,body)},201);
  if(section==='lineups'&&!comparing&&body?.kind==='staff')return reply(response,{id:book.staff.save(p,body)},201);
  if(section==='lineups'&&!comparing)return reply(response,{id:book.lineups.save(p,body)},201);
  if(action==='review'){
    if(!council)throw new StudioError('Check local model and review council permissions.',409);
    const mission=comparing?store.missions.critiques.compare(p,body):store.missions.critiques.request(p,section,body);
    return reply(response,{id:mission,nextRequest:randomUUID()},201);
  }
  if(action==='make'||action==='sheet')return reply(response,{id:production.save(p,section,body,action==='sheet')},201);
  if(action==='decide')return reply(response,book.decide(p,section,body));
  if(section==='save')return reply(response,{id:book.save(p,body).id},201);
  if(!body||typeof body!=='object'||Object.keys(body).length!==2)invalid();
  const choice=suggest(body.brief,project.media,body.key);
  return reply(response,{...choice,production:describeRoute(choice.key),
    shortcut:editShortcut(store.content,p,capabilities,body.brief,choice.key),
    connections:suggestConnections(workflows.get(choice.key)),
    space:handoffSpace(choice.key,project.media),lockLimit,settings:choiceFields(workflows.get(choice.key))});
}
