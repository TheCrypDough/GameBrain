import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {StudioError} from '../studio-fields.mjs';
import {canConsultSpecialists,findSpecialist,specialistConsultant} from '../specialist-roster.mjs';
import {studioLead} from '../lead-review.mjs';
import {isSubscription} from '../subscriptions/host.mjs';
import {contribution,proposal,sceneCrew} from './scene-crew.mjs';
import {filmContribution,filmProposal,filmCrew,checkedFilmCrew} from './film-crew.mjs';
import {isScriptPath,readScriptSelection} from '../screenplay/shots.mjs';
import {filmChoice} from '../story-lab/film-choice.mjs';
import {choiceOrigin} from '../story-lab/continuation.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const changed=()=>new StudioError('Reopen the source and review the scene crew again.',409);
const missing=()=>new StudioError('Open the original crew discussion for this passage.',409);
const goal=({direction,kept,format,brief,commands,approach,guidance})=>(format?'Plan three shots for one '+format+' film at 24 fps.':
  approach==='develop'?'Develop a new choice and its consequences for film and play.':'Propose one scene for the film and two choices for the game.')+
  (direction?'\nMy direction · '+direction:'')+
  (commands?'\nKeep action A · '+commands.left+'\nKeep action B · '+commands.right:'')+
  (!kept?'':format?'\nKeep final image · '+kept.picture3:'\nKeep outcome A · '+kept.leftValue+'\nKeep outcome B · '+kept.rightValue)+
  (guidance?'\nUse the selected continuity references with this '+(brief!==undefined?'brief.':'passage.')+' Leave all source material intact.':
    brief!==undefined?'\nUse this rehearsal brief only. Leave story decisions and drafts intact.':'\nLeave the chapter and story decisions intact.');
const members=seats=>seats.map(seat=>({...seat,role:findSpecialist(seat.id)}));
const playable=members(sceneCrew),linear=members(filmCrew);
const withSound=members(checkedFilmCrew);
const crewFor=(format,compareSound=true)=>format?(compareSound?withSound:linear):playable;

// This is a fixed Canvas question. Keep the selected occurrence and approval
// in the local mission, outside the model packet. No new store or queue.
export function createSceneMissions({db,write,scope,insertScope,mission,create,tasks,insertTask,startReady,
  reviewWork,questionRequest,repairResult,batchIdPattern,consultations,manuscript,storyLab}){
  const recent=db.prepare(`SELECT m.id,m.state,first.input ->> '$.chapterScene.pin.start' AS start
    FROM mission m JOIN mission_task first ON first.mission_id=m.id AND first.position=1
    WHERE m.project_id=? AND first.input ->> '$.chapterScene.pin.decision'=? AND first.input ->> '$.chapterScene.version'=?
    ORDER BY m.rowid DESC LIMIT 8`);
  const fromDesk=db.prepare(`SELECT m.id,m.state,substr(first.input ->> '$.deskScene.brief',1,48) AS label
    FROM mission m JOIN mission_task first ON first.mission_id=m.id AND first.position=1
    WHERE m.project_id=? AND first.input ->> '$.deskScene.version'=?
      AND first.input ->> '$.deskScene.after' IS ? AND first.input ->> '$.deskScene.path' IS ?
    ORDER BY m.rowid DESC LIMIT 8`);
  function roster(p,film=false,desk=false){
    const selected=consultations.routing(p).selected;
    const members=crewFor(film).map(({role,job})=>({name:role.name,job,model:selected.get(role.id)}));
    return {members,receipt:hash(desk?[p,film?'short-film':'rehearsal',members]:[p,members])};
  }
  // A rehearsal is a stand-alone copy typed or selected for these six
  // people. It has no chapter identity and cannot grant source approval.
  function source(p,request){
    if(request.path!==undefined){
      if(request.after!==undefined||typeof request.path!=='string'||!request.format&&!isScriptPath(request.path))throw changed();
      if(isScriptPath(request.path)){
        if(request.brief!==readScriptSelection(db,p,request.path).brief)throw changed();
      }else{
        const choice=filmChoice(storyLab.open,p,request.path);
        if(request.brief!==choice.brief||request.kept?.picture3!==choice.last)throw changed();
      }
    }
    if(request.approach!==undefined&&(request.approach!=='develop'||!Object.hasOwn(request,'brief')||request.after!==undefined))
      throw new StudioError('Develop a choice from an opening on the first writing desk.');
    if(request.after!==undefined){
      if(!Object.hasOwn(request,'brief'))throw changed();
      choiceOrigin(storyLab.open,p,request.after);
    }
    if(request.commands!==undefined){
      const pair=request.commands;
      const fold=label=>label.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ');
      if(!Object.hasOwn(request,'brief')||!pair||!isDeepStrictEqual(Object.keys(pair).sort(),['left','right'])||
        Object.values(pair).some(v=>typeof v!=='string'||!v||v.trim()!==v||v.length>60||!v.isWellFormed()||/[\p{Cc}]/u.test(v))||
        fold(pair.left)===fold(pair.right))
        throw new StudioError('Enter two different actions of up to 60 characters each or leave both blank.');
    }
    if(Object.hasOwn(request,'brief')){
      const text=request.brief;
      if(request.pin!==undefined||request.revision!==undefined||
        request.format!==undefined&&(!['landscape','portrait'].includes(request.format)||request.approach!==undefined||
          request.commands!==undefined||request.after!==undefined)||
        typeof text!=='string'||!text.trim()||text!==text.trim()||text.length>1100||!text.isWellFormed()||
        /[\x00-\x08\x0b-\x1f\x7f]/u.test(text))throw new StudioError('Give the crew a rehearsal brief of up to 1,100 characters.');
      return {text};
    }
    const passage=manuscript.passage(p,request.pin);
    if(passage.changed||passage.revision!==request.revision)throw changed();
    return passage;
  }
  function supporting(p,{format,guidance}){
    if(guidance===undefined)return {words:[],changed:false};
    if(!guidance||!isDeepStrictEqual(Object.keys(guidance).sort(),['receipt','references']))throw changed();
    const result=manuscript.continuity.preview(p,format?'film':'game',guidance.references);
    if(guidance.receipt!==result.receipt)throw changed();
    return result;
  }
  function summary(passage,words){
    return [passage.text,...words.map(x=>x.topic+' · '+x.name+'\n'+x.guide+(x.passage?'\n'+x.passage:''))].join('\n\n');
  }
  function checkRequest(p,request){
    const {requestId,scopeId,mode,direction,receipt,kept,format}=request;
    const line=(value,max)=>typeof value==='string'&&value.length<=max&&value.isWellFormed()&&!/[\p{Cc}]/u.test(value);
    if(!batchIdPattern.test(requestId??'')||!['yolo','mission'].includes(mode)||!line(direction,240))throw changed();
    if(format!==undefined&&!['portrait','landscape'].includes(format))throw new StudioError('Choose a film shape.');
    if(format&&kept&&(!isDeepStrictEqual(Object.keys(kept),['picture3'])||typeof kept.picture3!=='string'||
      !line(kept.picture3.replace(/[\n\t]/gu,' '),380)||!kept.picture3.trim()))
      throw new StudioError('Enter a final image of up to 380 characters or leave it blank.');
    if(!format&&kept&&(!isDeepStrictEqual(Object.keys(kept).sort(),['leftValue','rightValue'])||
      Object.values(kept).some(v=>!line(v,100)||!v.trim())||
      kept.leftValue.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ')===
        kept.rightValue.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ')))
      throw new StudioError('Enter two different outcomes of up to 100 characters each or leave both blank.');
    const desk=Object.hasOwn(request,'brief');
    const signature=desk&&format?hash(['short-film',p,requestId,scopeId,mode,direction,receipt,source(p,request).text,kept,format,...(request.path?[request.path]:[])]):
      desk?hash(['rehearsal',p,requestId,scopeId,mode,direction,receipt,source(p,request).text,kept,
      ...(request.commands?[request.commands]:[]),...(request.after?[request.after]:[]),...(request.path?[{path:request.path}]:[]),
      ...(request.approach?[{approach:request.approach}]:[])]):
      hash(['chapter-scene',p,requestId,scopeId,mode,direction,receipt,request.revision,request.pin,kept,...(format?[format]:[])]);
    const previous=questionRequest(p,requestId);
    if(!previous&&receipt!==roster(p,!!format,desk).receipt)throw changed();
    if(request.guidance!==undefined){
      const {changed:stale}=supporting(p,request);
      if(!previous&&stale)throw changed();
      return hash([signature,request.guidance]);
    }
    return signature;
  }
  function draft(p,request,initial,validate){
    return write(()=>{
      const {requestId,scopeId,mode,direction,kept,format}=request;
      const signature=checkRequest(p,request);
      const old=questionRequest(p,requestId);
      if(old){
        if(old.signature!==signature)throw changed();
        return old.id;
      }
      const passage=source(p,request);
      const {words}=supporting(p,request);
      if(db.prepare('SELECT 1 FROM project_brief WHERE project_id=? AND id=?').get(p,requestId))
        throw changed();
      let current=scope(p);
      if(!current&&initial&&!scopeId){
        insertScope(p,initial,mode,[specialistConsultant.id,studioLead.id].sort(),['plan']);
        current=scope(p);
      }else if(!current||current.id!==scopeId||current.mode!==mode)throw changed();
      if(!canConsultSpecialists(current))throw new StudioError('Allow Plan for Local specialist conversations in Missions.',409);
      const crew=crewFor(format);
      const names=crew.map(seat=>seat.role.name);
      const desk=Object.hasOwn(request,'brief');
      const title=isScriptPath(request.path)?(format?'Direct screenplay lines · Film crew':'Make screenplay lines playable · Scene crew'):
        request.path?'Film path '+(request.path.endsWith('.left')?'A':'B')+' · Film crew':
        desk&&format?'Direct a short film · Film crew':
        desk?(request.after?'Continue a choice':request.approach?'Develop a choice':'Rehearse an idea')+' · Scene crew':
        (format?'Film only':'Adapt a passage')+' · Chapter v'+passage.version;
      const id=create(p,{title,goal:goal(request)});
      for(const [index,{role,job}] of crew.entries()){
        const input=reviewWork(p,role,current);
        if(desk&&format)input.deskScene={version:2,compareSound:true,brief:passage.text,direction,format,...(kept&&{kept}),
          ...(request.path&&{path:request.path})};
        else if(desk)input.deskScene={version:1,brief:passage.text,direction,...(kept&&{kept}),
          ...(request.approach&&{approach:request.approach}),
          ...(request.commands&&{commands:request.commands}),...(request.after&&{after:request.after}),
          ...(request.path&&{path:request.path})};
        else input.chapterScene={version:format?2:1,revision:request.revision,pin:request.pin,direction,...(kept&&{kept}),...(format&&{format,compareSound:true})};
        if(request.guidance)(input.deskScene??input.chapterScene).guidance=request.guidance;
        input.specialistWork.canvasSource={kind:'direct',author:desk?(format?'Film brief':'Rehearsal brief'):'Selected passage',
          body:summary(passage,words),excerpt:true};
        input.canvasQuestion={scopeId:current.id,...(!index&&{requestId,signature,direct:true,recipients:names})};
        const task={roleId:role.id,specialist:role.name,agentId:specialistConsultant.id,action:'plan',instructions:job};
        validate(task,input);
        insertTask(id,index+1,task,input);
      }
      if(current.mode==='yolo')startReady(id,current);
      return id;
    });
  }

  // Bind each contribution to its original task. For chapter work re-read
  // the exact approval before every handoff. A desk uses its submitted copy.
  function inspect(p,id,ref,count){
    const passage=source(p,ref);
    const {words,changed:outdated}=supporting(p,ref);
    const content=summary(passage,words);
    const rows=tasks(id);
    if(ref.compareSound!==undefined&&(!ref.format||ref.compareSound!==true))throw missing();
    const crew=crewFor(ref.format,ref.compareSound===true);
    if(ref.version!==(ref.format?2:1)||mission(p,id).goal!==goal(ref)||rows.length!==crew.length)throw missing();
    const notes=[];
    for(const [i,row] of rows.entries()){
      const input=JSON.parse(row.input);
      const {role,job}=crew[i];
      const work=input.specialistWork;
      if(!isDeepStrictEqual(ref,reference(input))||row.specialist!==role.name||row.position!==i+1||
        row.agent_id!==specialistConsultant.id||row.action!=='plan'||row.instructions!==job||
        !input.reviewOnly||work?.roleId!==role.id||work.canvasSource?.body!==content)throw missing();
      if(i>=count)continue;
      const data=repairResult(id,row.id,'ollama');
      if(row.run_state!=='completed'||!data?.scenePart||
        (isSubscription(input.specialistModel?.provider)&&!row.reply_service))throw missing();
      const saved=ref.format?filmContribution(role.id,data.scenePart,ref.kept,ref.compareSound):
        contribution(role.id,data.scenePart,ref.kept);
      if(row.answer!==saved.answer||!isDeepStrictEqual(data.scenePart,saved.data.scenePart))throw missing();
      notes.push(saved.data.scenePart);
    }
    return {notes,passage:passage.text,words,outdated};
  }
  function reference(input){
    const ref=input?.deskScene??input?.chapterScene;
    if(!ref||(input.deskScene&&input.chapterScene)||Object.hasOwn(ref,'brief')!==!!input.deskScene)throw missing();
    return ref;
  }
  function prepare(p,id,input,position){
    if(scope(p)?.id!==input.canvasQuestion.scopeId)throw changed();
    const ref=reference(input);
    const {notes,passage,words,outdated}=inspect(p,id,ref,position-1);
    if(outdated)throw changed();
    return {direction:ref.direction,passage,notes,...(words.length&&{references:words}),...(ref.kept&&{kept:ref.kept}),
      ...(input.deskScene&&{rehearsal:true}),...(ref.after&&{continuation:true}),
      ...(ref.approach&&{approach:ref.approach}),
      ...(ref.commands&&{commands:ref.commands}),...(ref.format&&{format:ref.format}),...(ref.compareSound&&{compareSound:true})};
  }
  function status(p,detail,revision,film=false){
    const first=JSON.parse(detail.tasks[0]?.input||'null');
    const desk=revision===null;
    const ref=desk?first?.deskScene:first?.chapterScene;
    if(!ref||(!desk&&ref.revision!==revision)||!!ref.format!==film)
      throw new StudioError('No scene discussion for this source.',404);
    const {id,state}=detail;
    const out={id,state,...(desk?{brief:ref.brief,commands:ref.commands,...(ref.path&&{path:ref.path})}:{pin:ref.pin}),direction:ref.direction,kept:ref.kept,format:ref.format};
    if(ref.approach)out.approach=ref.approach;
    const current=scope(p);
    if(current?.id!==first.canvasQuestion.scopeId||detail.stale)return {...out,stale:true};
    const replies=detail.tasks.map(row=>({
      name:row.specialist,job:row.instructions,model:JSON.parse(row.input).specialistModel,
      state:row.run_state,service:row.reply_service?JSON.parse(row.reply_service):null,
      local:row.local_model&&row.model_provider+' · '+row.local_model
    }));
    const count=replies.findIndex(r=>r.state!=='completed');
    const n=count<0?replies.length:count;
    try{
      const {notes,words,outdated}=inspect(p,id,ref,n);
      if(words.length)out.guides=words;
      if(outdated)return {...out,stale:true,referenceChanged:true};
      for(let i=0;i<n;i++)replies[i].body=detail.tasks[i].answer;
      const action=detail.complete?null:state==='draft'&&current.mode==='mission'?'approve':
        state==='ready'?'pause':state==='paused'?'resume':null;
      const suggestion=detail.complete&&(film?filmProposal(notes,ref.format,ref.kept):proposal(notes,source(p,ref).text,ref.kept,ref.commands));
      return {...out,replies,action,reviewed:detail.reviewKey,...(suggestion&&{proposal:suggestion})};
    }catch{return {...out,stale:true}}
  }
  function deskOrigin(p,id){
    return db.prepare(`SELECT first.input ->> '$.deskScene.after' AS afterChoice FROM mission m
      JOIN mission_task first ON first.mission_id=m.id AND first.position=1
      WHERE m.project_id=? AND m.id=? AND first.input ->> '$.deskScene.version'=1`).get(p,id)?.afterChoice??null;
  }
  return {checkRequest,draft,prepare,status,roster,deskOrigin,deskList:(p,after=null,film=false,path=null)=>fromDesk.all(p,film?2:1,after,path),
    list:(p,decision,film=false)=>recent.all(p,decision,film?2:1)};
}
